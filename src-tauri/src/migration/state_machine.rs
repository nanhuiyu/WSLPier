use super::precheck::MigrationPreCheck;
use crate::wsl::WslCommand;
use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::Instant;
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;
use tracing::{error, info, warn};

/// 迁移阶段
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MigrationPhase {
    /// 准备中（参数确认）
    Preparing,
    /// 预检查（路径、空间、权限）
    PreChecking,
    /// 关闭 WSL 发行版
    ShuttingDown,
    /// 官方导出 tar 包
    Exporting,
    /// 注销旧发行版，释放原名称
    Unregistering,
    /// 官方导入到目标目录
    Importing,
    /// 清理临时导出包
    Cleaning,
    /// 完成
    Done,
    /// 失败
    Failed,
    /// 已取消
    Cancelled,
}

impl std::fmt::Display for MigrationPhase {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Preparing => write!(f, "准备中"),
            Self::PreChecking => write!(f, "预检查"),
            Self::ShuttingDown => write!(f, "关闭 WSL"),
            Self::Exporting => write!(f, "官方导出"),
            Self::Unregistering => write!(f, "注销原发行版"),
            Self::Importing => write!(f, "官方导入"),
            Self::Cleaning => write!(f, "清理中"),
            Self::Done => write!(f, "完成"),
            Self::Failed => write!(f, "失败"),
            Self::Cancelled => write!(f, "已取消"),
        }
    }
}

/// 迁移状态
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MigrationState {
    /// 当前阶段
    pub phase: MigrationPhase,
    /// 进度百分比 0~100
    pub percent: f64,
    /// 当前阶段描述
    pub message: String,
    /// 传输速率（字节/秒）
    pub speed_bytes_per_sec: f64,
    /// 预估剩余秒数
    pub eta_seconds: f64,
    /// 已处理字节数。官方 export/import 不暴露精确进度，这里使用临时 tar / ext4.vhdx 文件大小估算。
    pub bytes_copied: u64,
    /// 参考总字节数。通常使用迁移前的源 VHDX 大小作为估算基准。
    pub total_bytes: u64,
    /// 保留字段。官方 export/import 路线不再手动计算 SHA-256。
    pub hash: String,
    /// 错误信息（失败时填入）
    pub error: Option<String>,
}

/// 迁移事务日志（持久化到 SQLite）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MigrationLog {
    pub id: String,
    pub distro_name: String,
    pub source_path: String,
    pub target_dir: String,
    pub target_path: String,
    pub phase: MigrationPhase,
    pub bytes_copied: u64,
    pub total_bytes: u64,
    pub hash: String,
    pub created_at: String,
    pub updated_at: String,
    pub error: Option<String>,
    pub delete_source_after: bool,
}

/// 迁移请求
#[derive(Debug, Clone)]
pub struct MigrationRequest {
    pub distro_name: String,
    pub source_path: String,
    pub target_dir: String,
    /// 历史字段名保留给前端 IPC。官方路线下表示“迁移成功后删除临时导出包”。
    pub delete_source_after: bool,
}

/// 迁移任务（完整的迁移流程控制器）
pub struct MigrationJob;

impl MigrationJob {
    /// 执行完整的官方 export/import 迁移流程
    ///
    /// # 状态机流程
    /// [Preparing] → [PreChecking] → [ShuttingDown] → [Exporting] → [Unregistering] → [Importing] → [Cleaning] → [Done]
    pub async fn execute(
        request: &MigrationRequest,
        cancel_token: CancellationToken,
        progress_tx: mpsc::UnboundedSender<MigrationState>,
    ) -> Result<MigrationState> {
        let start_time = Instant::now();
        let job_id = uuid_simple();
        let target_dir = normalize_dir(&request.target_dir);
        let target_vhdx = PathBuf::from(&target_dir).join("ext4.vhdx");
        let archive_path = PathBuf::from(format!(
            "{}.vibewsl-migration-{}.tar",
            target_dir,
            job_id
        ));
        let archive_path_str = archive_path.to_string_lossy().to_string();
        let target_vhdx_str = target_vhdx.to_string_lossy().to_string();

        info!(
            job_id = %job_id,
            distro = %request.distro_name,
            source = %request.source_path,
            target = %target_dir,
            archive = %archive_path_str,
            "开始官方 export/import 迁移任务"
        );

        emit_state(&progress_tx, MigrationState {
            phase: MigrationPhase::Preparing,
            percent: 0.0,
            message: "准备官方 export/import 迁移参数...".to_string(),
            speed_bytes_per_sec: 0.0,
            eta_seconds: 0.0,
            bytes_copied: 0,
            total_bytes: 0,
            hash: String::new(),
            error: None,
        });

        let log = MigrationLog {
            id: job_id.clone(),
            distro_name: request.distro_name.clone(),
            source_path: request.source_path.clone(),
            target_dir: target_dir.clone(),
            target_path: target_vhdx_str.clone(),
            phase: MigrationPhase::Preparing,
            bytes_copied: 0,
            total_bytes: 0,
            hash: String::new(),
            created_at: chrono::Local::now().to_rfc3339(),
            updated_at: chrono::Local::now().to_rfc3339(),
            error: None,
            delete_source_after: request.delete_source_after,
        };
        Self::save_log(&log).ok();

        if cancel_token.is_cancelled() {
            return Ok(Self::emit_cancelled(&progress_tx, &job_id, "迁移已取消"));
        }

        emit_state(&progress_tx, MigrationState {
            phase: MigrationPhase::PreChecking,
            percent: 2.0,
            message: "执行官方迁移预检查...".to_string(),
            speed_bytes_per_sec: 0.0,
            eta_seconds: 0.0,
            bytes_copied: 0,
            total_bytes: 0,
            hash: String::new(),
            error: None,
        });

        let precheck = MigrationPreCheck::run(
            &request.distro_name,
            &request.source_path,
            &target_dir,
        )
        .await?;

        if !precheck.all_passed {
            let errors = precheck.errors.join("; ");
            error!(errors = %errors, "迁移预检查失败");
            emit_state(&progress_tx, MigrationState {
                phase: MigrationPhase::Failed,
                percent: 2.0,
                message: format!("预检查失败: {}", &errors),
                speed_bytes_per_sec: 0.0,
                eta_seconds: 0.0,
                bytes_copied: 0,
                total_bytes: precheck.source_size_bytes,
                hash: String::new(),
                error: Some(errors.clone()),
            });
            Self::update_log_phase(&job_id, MigrationPhase::Failed, Some(&errors), 0, precheck.source_size_bytes).ok();
            anyhow::bail!("预检查失败: {}", errors);
        }

        let source_size = precheck.source_size_bytes;

        if target_vhdx.exists() {
            let err_msg = format!(
                "目标目录已存在 ext4.vhdx，为避免覆盖或误注册，请换一个空目录: {}",
                target_vhdx_str
            );
            emit_failed(&progress_tx, 2.0, &err_msg, source_size);
            Self::update_log_phase(&job_id, MigrationPhase::Failed, Some(&err_msg), 0, source_size).ok();
            anyhow::bail!("{}", err_msg);
        }

        if cancel_token.is_cancelled() {
            return Ok(Self::emit_cancelled(&progress_tx, &job_id, "迁移已取消"));
        }

        emit_state(&progress_tx, MigrationState {
            phase: MigrationPhase::ShuttingDown,
            percent: 5.0,
            message: "正在关闭 WSL，确保导出基线稳定...".to_string(),
            speed_bytes_per_sec: 0.0,
            eta_seconds: 0.0,
            bytes_copied: 0,
            total_bytes: source_size,
            hash: String::new(),
            error: None,
        });
        WslCommand::shutdown_all()
            .await
            .context("无法关闭 WSL 子系统")?;
        tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        Self::update_log_phase(&job_id, MigrationPhase::ShuttingDown, None, 0, source_size).ok();

        if cancel_token.is_cancelled() {
            return Ok(Self::emit_cancelled(&progress_tx, &job_id, "迁移已取消"));
        }

        emit_state(&progress_tx, MigrationState {
            phase: MigrationPhase::Exporting,
            percent: 8.0,
            message: "正在通过 wsl --export 导出发行版...".to_string(),
            speed_bytes_per_sec: 0.0,
            eta_seconds: 0.0,
            bytes_copied: 0,
            total_bytes: source_size,
            hash: String::new(),
            error: None,
        });

        let export_monitor_stop = CancellationToken::new();
        let export_monitor = tokio::spawn(monitor_file_progress(
            archive_path_str.clone(),
            source_size,
            8.0,
            55.0,
            MigrationPhase::Exporting,
            "官方导出中".to_string(),
            progress_tx.clone(),
            export_monitor_stop.clone(),
        ));

        let export_result = WslCommand::export_distro_cancellable(
            &request.distro_name,
            &archive_path_str,
            cancel_token.clone(),
        )
        .await;
        export_monitor_stop.cancel();
        export_monitor.abort();

        if let Err(e) = export_result {
            let _ = tokio::fs::remove_file(&archive_path_str).await;
            if cancel_token.is_cancelled() {
                return Ok(Self::emit_cancelled(&progress_tx, &job_id, "迁移已取消，已清理未完成的临时导出包"));
            }
            let err_msg = format!("官方导出失败: {}", e);
            emit_failed(&progress_tx, 8.0, &err_msg, source_size);
            Self::update_log_phase(&job_id, MigrationPhase::Failed, Some(&err_msg), 0, source_size).ok();
            anyhow::bail!("{}", err_msg);
        }
        Self::update_log_phase(&job_id, MigrationPhase::Exporting, None, source_size, source_size).ok();

        if cancel_token.is_cancelled() {
            let _ = tokio::fs::remove_file(&archive_path_str).await;
            return Ok(Self::emit_cancelled(&progress_tx, &job_id, "迁移已取消，已清理临时导出包"));
        }

        emit_state(&progress_tx, MigrationState {
            phase: MigrationPhase::Unregistering,
            percent: 58.0,
            message: "正在注销原发行版，释放原名称...".to_string(),
            speed_bytes_per_sec: 0.0,
            eta_seconds: 0.0,
            bytes_copied: source_size,
            total_bytes: source_size,
            hash: String::new(),
            error: None,
        });
        WslCommand::unregister_with_timeout(&request.distro_name, 180)
            .await
            .context("注销原发行版失败或超时")?;
        Self::update_log_phase(&job_id, MigrationPhase::Unregistering, None, source_size, source_size).ok();

        emit_state(&progress_tx, MigrationState {
            phase: MigrationPhase::Importing,
            percent: 65.0,
            message: "正在通过 wsl --import 导入到目标目录...".to_string(),
            speed_bytes_per_sec: 0.0,
            eta_seconds: 0.0,
            bytes_copied: 0,
            total_bytes: source_size,
            hash: String::new(),
            error: None,
        });

        let import_monitor_stop = CancellationToken::new();
        let import_monitor = tokio::spawn(monitor_file_progress(
            target_vhdx_str.clone(),
            source_size,
            65.0,
            92.0,
            MigrationPhase::Importing,
            "官方导入中".to_string(),
            progress_tx.clone(),
            import_monitor_stop.clone(),
        ));

        let import_result = WslCommand::import_from_tar_cancellable(
            &request.distro_name,
            &target_dir,
            &archive_path_str,
            cancel_token.clone(),
        )
        .await;
        import_monitor_stop.cancel();
        import_monitor.abort();

        if let Err(e) = import_result {
            let import_err = e.to_string();
            let rollback_result = rollback_from_archive(
                &request.distro_name,
                &request.source_path,
                &archive_path_str,
            )
            .await;

            if cancel_token.is_cancelled() && rollback_result.is_ok() {
                warn!("迁移在导入阶段取消，已尝试回滚到原位置");
                return Ok(Self::emit_cancelled(&progress_tx, &job_id, "迁移已取消，已尝试把发行版导回原位置"));
            }

            let err_msg = match rollback_result {
                Ok(()) => format!("官方导入失败，已尝试回滚到原位置。错误: {}", import_err),
                Err(rollback_err) => format!(
                    "官方导入失败，且回滚失败。临时导出包仍保留在 {}，可手动使用 wsl --import 恢复。导入错误: {}; 回滚错误: {}",
                    archive_path_str,
                    import_err,
                    rollback_err
                ),
            };
            emit_failed(&progress_tx, 65.0, &err_msg, source_size);
            Self::update_log_phase(&job_id, MigrationPhase::Failed, Some(&err_msg), 0, source_size).ok();
            anyhow::bail!("{}", err_msg);
        }
        Self::update_log_phase(&job_id, MigrationPhase::Importing, None, source_size, source_size).ok();

        if request.delete_source_after {
            emit_state(&progress_tx, MigrationState {
                phase: MigrationPhase::Cleaning,
                percent: 95.0,
                message: "正在删除临时导出包...".to_string(),
                speed_bytes_per_sec: 0.0,
                eta_seconds: 0.0,
                bytes_copied: source_size,
                total_bytes: source_size,
                hash: String::new(),
                error: None,
            });
            if let Err(e) = tokio::fs::remove_file(&archive_path_str).await {
                warn!("删除临时导出包失败（不影响迁移结果）: {}", e);
            }
        } else {
            info!(archive = %archive_path_str, "按用户选择保留临时导出包");
        }

        let elapsed = start_time.elapsed();
        let state = MigrationState {
            phase: MigrationPhase::Done,
            percent: 100.0,
            message: format!(
                "迁移完成。已通过官方 export/import 路线导入到目标目录，耗时 {:.1} 秒。{}",
                elapsed.as_secs_f64(),
                if request.delete_source_after {
                    "临时导出包已清理。".to_string()
                } else {
                    format!("临时导出包已保留：{}", archive_path_str)
                }
            ),
            speed_bytes_per_sec: if elapsed.as_secs_f64() > 0.0 {
                source_size as f64 / elapsed.as_secs_f64()
            } else {
                0.0
            },
            eta_seconds: 0.0,
            bytes_copied: source_size,
            total_bytes: source_size,
            hash: String::new(),
            error: None,
        };

        emit_state(&progress_tx, state.clone());
        Self::update_log_phase(&job_id, MigrationPhase::Done, None, source_size, source_size).ok();
        info!(job_id = %job_id, distro = %request.distro_name, "官方 export/import 迁移任务完成");

        Ok(state)
    }

    // ================================================================
    // 事务日志（SQLite）
    // ================================================================

    /// 保存迁移日志到 SQLite
    fn save_log(log: &MigrationLog) -> Result<()> {
        let db = Self::open_db()?;

        db.execute(
            "CREATE TABLE IF NOT EXISTS migration_logs (
                id TEXT PRIMARY KEY,
                distro_name TEXT NOT NULL,
                source_path TEXT NOT NULL,
                target_dir TEXT NOT NULL,
                target_path TEXT NOT NULL,
                phase TEXT NOT NULL,
                bytes_copied INTEGER NOT NULL DEFAULT 0,
                total_bytes INTEGER NOT NULL DEFAULT 0,
                hash TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                error TEXT,
                delete_source_after INTEGER NOT NULL DEFAULT 0
            )",
            [],
        )
        .context("创建 migration_logs 表失败")?;

        db.execute(
            "INSERT OR REPLACE INTO migration_logs
             (id, distro_name, source_path, target_dir, target_path, phase, bytes_copied, total_bytes, hash, created_at, updated_at, error, delete_source_after)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            rusqlite::params![
                log.id,
                log.distro_name,
                log.source_path,
                log.target_dir,
                log.target_path,
                serde_json::to_string(&log.phase).unwrap_or_default(),
                log.bytes_copied as i64,
                log.total_bytes as i64,
                log.hash,
                log.created_at,
                chrono::Local::now().to_rfc3339(),
                log.error,
                if log.delete_source_after { 1 } else { 0 },
            ],
        )
        .context("保存迁移日志失败")?;

        Ok(())
    }

    /// 更新迁移日志的阶段
    fn update_log_phase(
        id: &str,
        phase: MigrationPhase,
        error: Option<&str>,
        bytes_copied: u64,
        total_bytes: u64,
    ) -> Result<()> {
        let db = Self::open_db()?;
        db.execute(
            "UPDATE migration_logs SET phase = ?1, error = ?2, bytes_copied = ?3, total_bytes = ?4, updated_at = ?5 WHERE id = ?6",
            rusqlite::params![
                serde_json::to_string(&phase).unwrap_or_default(),
                error,
                bytes_copied as i64,
                total_bytes as i64,
                chrono::Local::now().to_rfc3339(),
                id,
            ],
        )
        .context("更新迁移日志失败")?;
        Ok(())
    }

    /// 获取可恢复的迁移任务（上次中断的）
    pub fn get_resumable_jobs() -> Result<Vec<MigrationLog>> {
        let db = Self::open_db()?;

        let mut stmt = db
            .prepare(
                "SELECT id, distro_name, source_path, target_dir, target_path, phase, bytes_copied, total_bytes, hash, created_at, updated_at, error, delete_source_after
                 FROM migration_logs WHERE phase NOT IN ('\"done\"', '\"cancelled\"', '\"failed\"')
                 ORDER BY updated_at DESC",
            )
            .context("查询可恢复任务失败")?;

        let logs = stmt
            .query_map([], |row| {
                let phase_str: String = row.get(5)?;
                let phase: MigrationPhase =
                    serde_json::from_str(&phase_str).unwrap_or(MigrationPhase::Failed);

                Ok(MigrationLog {
                    id: row.get(0)?,
                    distro_name: row.get(1)?,
                    source_path: row.get(2)?,
                    target_dir: row.get(3)?,
                    target_path: row.get(4)?,
                    phase,
                    bytes_copied: row.get::<_, i64>(6)? as u64,
                    total_bytes: row.get::<_, i64>(7)? as u64,
                    hash: row.get(8)?,
                    created_at: row.get(9)?,
                    updated_at: row.get(10)?,
                    error: row.get(11)?,
                    delete_source_after: row.get::<_, i64>(12)? != 0,
                })
            })?
            .filter_map(|r| r.ok())
            .collect();

        Ok(logs)
    }

    /// 打开 SQLite 数据库
    fn open_db() -> Result<rusqlite::Connection> {
        let db_path = Self::db_path();
        let conn = rusqlite::Connection::open(&db_path)
            .with_context(|| format!("无法打开数据库: {}", db_path))?;
        Ok(conn)
    }

    /// 数据库文件路径
    fn db_path() -> String {
        let app_data = std::env::var("APPDATA")
            .unwrap_or_else(|_| ".".to_string());
        let dir = format!("{}\\WSL Pier", app_data);
        std::fs::create_dir_all(&dir).ok();
        format!("{}\\migration.db", dir)
    }

    fn emit_cancelled(
        progress_tx: &mpsc::UnboundedSender<MigrationState>,
        job_id: &str,
        message: &str,
    ) -> MigrationState {
        let state = MigrationState {
            phase: MigrationPhase::Cancelled,
            percent: 0.0,
            message: message.to_string(),
            speed_bytes_per_sec: 0.0,
            eta_seconds: 0.0,
            bytes_copied: 0,
            total_bytes: 0,
            hash: String::new(),
            error: None,
        };
        emit_state(progress_tx, state.clone());
        Self::update_log_phase(job_id, MigrationPhase::Cancelled, None, 0, 0).ok();
        state
    }
}

/// 发送状态到前端
fn emit_state(tx: &mpsc::UnboundedSender<MigrationState>, state: MigrationState) {
    let _ = tx.send(state);
}

fn emit_failed(
    tx: &mpsc::UnboundedSender<MigrationState>,
    percent: f64,
    message: &str,
    total_bytes: u64,
) {
    emit_state(tx, MigrationState {
        phase: MigrationPhase::Failed,
        percent,
        message: message.to_string(),
        speed_bytes_per_sec: 0.0,
        eta_seconds: 0.0,
        bytes_copied: 0,
        total_bytes,
        hash: String::new(),
        error: Some(message.to_string()),
    });
}

async fn monitor_file_progress(
    file_path: String,
    total_bytes: u64,
    min_percent: f64,
    max_percent: f64,
    phase: MigrationPhase,
    label: String,
    progress_tx: mpsc::UnboundedSender<MigrationState>,
    stop_token: CancellationToken,
) {
    let start = Instant::now();
    let mut last_size = 0u64;
    let mut last_time = Instant::now();

    loop {
        if stop_token.is_cancelled() {
            break;
        }

        let current_size = tokio::fs::metadata(&file_path)
            .await
            .map(|m| m.len())
            .unwrap_or(0);
        let capped_size = current_size.min(total_bytes);
        let file_ratio = if total_bytes > 0 {
            capped_size as f64 / total_bytes as f64
        } else {
            0.0
        };
        let percent = min_percent + file_ratio * (max_percent - min_percent);

        let now = Instant::now();
        let elapsed = now.duration_since(last_time).as_secs_f64();
        let speed = if elapsed > 0.0 && current_size >= last_size {
            (current_size - last_size) as f64 / elapsed
        } else {
            0.0
        };
        let eta = if speed > 0.0 && total_bytes > capped_size {
            (total_bytes - capped_size) as f64 / speed
        } else {
            0.0
        };

        emit_state(&progress_tx, MigrationState {
            phase,
            percent: percent.min(max_percent),
            message: format!(
                "{}... {} / {}",
                label,
                crate::utils::format_bytes_display(current_size),
                crate::utils::format_bytes_display(total_bytes),
            ),
            speed_bytes_per_sec: speed,
            eta_seconds: eta,
            bytes_copied: current_size,
            total_bytes,
            hash: String::new(),
            error: None,
        });

        last_size = current_size;
        last_time = now;

        let _ = tokio::time::timeout(
            std::time::Duration::from_secs(1),
            stop_token.cancelled(),
        )
        .await;

        if start.elapsed() > std::time::Duration::from_secs(24 * 60 * 60) {
            warn!(file = %file_path, "迁移进度监控超过 24 小时，停止监控任务");
            break;
        }
    }
}

async fn rollback_from_archive(
    distro_name: &str,
    source_path: &str,
    archive_path: &str,
) -> Result<()> {
    let original_dir = Path::new(source_path)
        .parent()
        .ok_or_else(|| anyhow::anyhow!("无法从源 VHDX 路径推断原安装目录"))?;
    let original_dir_str = original_dir.to_string_lossy().to_string();

    warn!(distro = distro_name, target = %original_dir_str, "尝试从临时导出包回滚发行版");
    let _ = WslCommand::unregister_with_timeout(distro_name, 60).await;
    tokio::fs::create_dir_all(original_dir)
        .await
        .with_context(|| format!("无法重新创建原安装目录: {}", original_dir_str))?;
    WslCommand::import_from_tar(distro_name, &original_dir_str, archive_path)
        .await
        .context("从临时导出包回滚到原位置失败")?;
    Ok(())
}

fn normalize_dir(path: &str) -> String {
    let normalized = path.trim().replace('/', "\\");
    let trimmed = normalized.as_str();
    if trimmed.len() == 3 && trimmed.as_bytes()[1] == b':' && trimmed.ends_with('\\') {
        return trimmed.to_string();
    }
    trimmed.trim_end_matches('\\').to_string()
}

/// 简易 UUID 生成（基于时间戳 + 随机数，不依赖 uuid crate）
fn uuid_simple() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let rand: u32 = rand_u32();
    format!("{:016x}-{:08x}", ts, rand)
}

fn rand_u32() -> u32 {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    let s = RandomState::new();
    let mut hasher = s.build_hasher();
    hasher.write_u64(
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos() as u64,
    );
    hasher.finish() as u32
}
