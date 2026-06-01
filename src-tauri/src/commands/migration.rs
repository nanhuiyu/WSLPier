use crate::migration::{MigrationJob, MigrationPhase, MigrationRequest, MigrationState};
use crate::wsl::WslCommand;
use std::collections::HashMap;
use std::sync::{Arc, OnceLock};
use tauri::{command, AppHandle, Emitter};
use tokio::sync::{mpsc, Mutex};
use tokio_util::sync::CancellationToken;
use tracing::{error, info};

/// 全局迁移取消令牌存储
///
/// 用于在前端发起取消请求时，找到对应任务的 CancellationToken 并触发取消。
fn get_cancel_tokens() -> &'static Arc<Mutex<HashMap<String, CancellationToken>>> {
    static INSTANCE: OnceLock<Arc<Mutex<HashMap<String, CancellationToken>>>> = OnceLock::new();
    INSTANCE.get_or_init(|| Arc::new(Mutex::new(HashMap::new())))
}

/// 发起迁移请求
///
/// 异步执行，通过 Tauri Event 实时推送进度到前端。
#[command]
pub async fn migrate_distro(
    app: AppHandle,
    distro_name: String,
    target_dir: String,
    delete_source: bool,
) -> Result<String, String> {
    info!(
        distro = %distro_name,
        target = %target_dir,
        delete_source,
        "IPC: migrate_distro"
    );

    if WslCommand::is_docker_managed_distro(&distro_name) {
        return Err("docker-desktop 是 Docker Desktop 管理的内部发行版，请优先使用 Docker Desktop 自带的数据位置与清理功能".to_string());
    }

    // 获取源 VHDX 路径
    let distros = WslCommand::list_distros()
        .await
        .map_err(|e| e.to_string())?;

    let distro = distros
        .iter()
        .find(|d| d.name == distro_name)
        .ok_or_else(|| format!("找不到发行版: {}", distro_name))?;

    if distro.vhdx_path.is_empty() {
        return Err("找不到该发行版的 VHDX 文件路径".to_string());
    }

    let source_path = distro.vhdx_path.clone();
    let request = MigrationRequest {
        distro_name: distro_name.clone(),
        source_path,
        target_dir: target_dir.clone(),
        delete_source_after: delete_source,
    };

    // 创建取消令牌
    let cancel_token = CancellationToken::new();
    let job_id = format!(
        "migration-{}-{}",
        distro_name,
        chrono::Local::now().timestamp()
    );

    // 存储取消令牌
    get_cancel_tokens()
        .lock()
        .await
        .insert(job_id.clone(), cancel_token.clone());

    // 创建进度通道
    let (progress_tx, mut progress_rx) = mpsc::unbounded_channel::<MigrationState>();

    // 启动进度转发任务：监听 channel 并通过 Tauri Event 推送到前端
    let app_handle = app.clone();
    let forward_job_id = job_id.clone();
    let _forward_handle = tokio::spawn(async move {
        while let Some(state) = progress_rx.recv().await {
            let _ = app_handle.emit("wsl://migration-progress", &state);
        }
        // channel 关闭时清理取消令牌
        get_cancel_tokens().lock().await.remove(&forward_job_id);
    });

    // 启动迁移任务
    let job_id_clone = job_id.clone();
    tokio::spawn(async move {
        let result = MigrationJob::execute(&request, cancel_token, progress_tx).await;

        match result {
            Ok(state) => {
                info!(job_id = %job_id_clone, phase = ?state.phase, "迁移任务结束");
            }
            Err(e) => {
                error!(job_id = %job_id_clone, error = %e, "迁移任务失败");
                // 发送失败状态到前端
                let _ = app.emit(
                    "wsl://migration-progress",
                    &MigrationState {
                        phase: MigrationPhase::Failed,
                        percent: 0.0,
                        message: format!("迁移失败: {}", e),
                        speed_bytes_per_sec: 0.0,
                        eta_seconds: 0.0,
                        bytes_copied: 0,
                        total_bytes: 0,
                        hash: String::new(),
                        error: Some(e.to_string()),
                    },
                );
            }
        }
    });

    Ok(job_id)
}

/// 取消正在进行的迁移
#[command]
pub async fn cancel_migration(job_id: String) -> Result<(), String> {
    info!(job_id = %job_id, "IPC: cancel_migration");

    let tokens = get_cancel_tokens().lock().await;
    if let Some(token) = tokens.get(&job_id) {
        token.cancel();
        Ok(())
    } else {
        Err(format!("找不到迁移任务: {}", job_id))
    }
}

/// 查询可恢复的迁移任务
#[command]
pub async fn get_resumable_migrations() -> Result<Vec<serde_json::Value>, String> {
    info!("IPC: get_resumable_migrations");

    match MigrationJob::get_resumable_jobs() {
        Ok(jobs) => {
            let values: Vec<serde_json::Value> = jobs
                .into_iter()
                .map(|j| serde_json::to_value(&j).unwrap_or_default())
                .collect();
            Ok(values)
        }
        Err(e) => {
            error!("查询可恢复迁移任务失败: {}", e);
            Err(e.to_string())
        }
    }
}
