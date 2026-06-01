use anyhow::{Context, Result};
use sha2::{Digest, Sha256};
use std::path::Path;
use std::time::{Duration, Instant};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::mpsc;
use tracing::{info, warn};

/// 复制进度信息
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct CopyProgress {
    /// 已复制字节数
    pub bytes_copied: u64,
    /// 总字节数
    pub total_bytes: u64,
    /// 进度百分比 0.0 ~ 100.0
    pub percent: f64,
    /// 当前传输速率（字节/秒）
    pub speed_bytes_per_sec: f64,
    /// 预估剩余秒数
    pub eta_seconds: f64,
    /// 当前阶段描述
    pub phase: String,
}

/// 流式复制引擎
///
/// 核心特性：
/// - 流式复制，每 512KB 回调一次进度
/// - 同时计算 SHA-256 哈希（读取时计算，零额外 IO 开销）
/// - 支持取消（通过 tokio::CancellationToken）
/// - 支持断点续传（从 offset 位置开始复制）
pub struct StreamingCopier;

/// 每次读取的缓冲区大小：512 KB
const BUFFER_SIZE: usize = 512 * 1024;

/// 进度回调间隔：每复制 512KB 报告一次
const PROGRESS_INTERVAL_BYTES: u64 = 512 * 1024;

impl StreamingCopier {
    /// 执行流式复制
    ///
    /// # Arguments
    /// * `source` - 源文件路径
    /// * `target` - 目标文件路径
    /// * `cancel_token` - 取消令牌，调用 cancel() 可中止复制
    /// * `progress_tx` - 进度发送通道，每 512KB 发送一次进度
    ///
    /// # Returns
    /// (SHA-256 哈希 hex 字符串, 实际复制字节数)
    pub async fn copy(
        source: &str,
        target: &str,
        cancel_token: tokio_util::sync::CancellationToken,
        progress_tx: mpsc::UnboundedSender<CopyProgress>,
    ) -> Result<(String, u64)> {
        Self::copy_with_offset(source, target, 0, cancel_token, progress_tx).await
    }

    /// 从指定偏移量开始复制（用于断点续传）
    ///
    /// # Arguments
    /// * `source` - 源文件路径
    /// * `target` - 目标文件路径
    /// * `offset` - 起始偏移量（字节），0 表示从头开始
    /// * `cancel_token` - 取消令牌
    /// * `progress_tx` - 进度通道
    ///
    /// # Returns
    /// (SHA-256 哈希 hex 字符串, 实际复制字节数)
    pub async fn copy_with_offset(
        source: &str,
        target: &str,
        offset: u64,
        cancel_token: tokio_util::sync::CancellationToken,
        progress_tx: mpsc::UnboundedSender<CopyProgress>,
    ) -> Result<(String, u64)> {
        let source_path = Path::new(source);
        let target_path = Path::new(target);

        let total_size = tokio::fs::metadata(source_path)
            .await
            .context("无法读取源文件大小")?
            .len();

        if total_size == 0 {
            anyhow::bail!("源文件大小为 0，无法复制");
        }

        info!(
            source,
            target,
            total_size,
            offset,
            "开始流式复制"
        );

        // 打开源文件
        let mut reader = tokio::fs::File::open(source_path)
            .await
            .context("无法打开源文件")?;

        // 如果有偏移量，跳过已复制的部分
        if offset > 0 {
            use tokio::io::AsyncSeekExt;
            reader
                .seek(std::io::SeekFrom::Start(offset))
                .await
                .context("无法定位到断点位置")?;
            info!(offset, "已跳到断点位置");
        }

        // 打开/创建目标文件
        let mut writer = if offset > 0 {
            // 断点续传：以追加模式打开
            tokio::fs::OpenOptions::new()
                .write(true)
                .open(target_path)
                .await
                .context("无法打开目标文件进行续写")?
        } else {
            // 全新复制：创建新文件
            tokio::fs::File::create(target_path)
                .await
                .context("无法创建目标文件")?
        };

        // SHA-256 哈希器
        let mut hasher = Sha256::new();

        // 复制状态
        let mut bytes_copied: u64 = offset;
        let mut last_progress_bytes: u64 = offset;
        let mut buffer = vec![0u8; BUFFER_SIZE];
        let start_time = Instant::now();
        let mut last_speed_calc_time = start_time;
        let mut last_speed_calc_bytes = offset;

        // 初始进度
        let _ = progress_tx.send(CopyProgress {
            bytes_copied,
            total_bytes: total_size,
            percent: if total_size > 0 {
                (bytes_copied as f64 / total_size as f64) * 100.0
            } else {
                0.0
            },
            speed_bytes_per_sec: 0.0,
            eta_seconds: 0.0,
            phase: "复制中".to_string(),
        });

        loop {
            // 检查取消
            if cancel_token.is_cancelled() {
                warn!("复制被用户取消");
                // 确保数据刷新到磁盘
                writer.flush().await.ok();
                anyhow::bail!("迁移已取消");
            }

            // 读取一块数据
            let n = reader
                .read(&mut buffer)
                .await
                .context("读取源文件失败")?;

            if n == 0 {
                break; // 读取完毕
            }

            // 写入目标
            writer
                .write_all(&buffer[..n])
                .await
                .context("写入目标文件失败")?;

            // 更新 SHA-256
            hasher.update(&buffer[..n]);

            bytes_copied += n as u64;

            // 进度回调（每 PROGRESS_INTERVAL_BYTES 报告一次）
            if bytes_copied - last_progress_bytes >= PROGRESS_INTERVAL_BYTES
                || bytes_copied >= total_size
            {
                let percent = (bytes_copied as f64 / total_size as f64) * 100.0;

                // 计算实时速率（使用最近 1 秒的窗口）
                let now = Instant::now();
                let elapsed_since_calc = now.duration_since(last_speed_calc_time);
                let speed = if elapsed_since_calc >= Duration::from_millis(500) {
                    let delta_bytes = bytes_copied - last_speed_calc_bytes;
                    let speed = delta_bytes as f64 / elapsed_since_calc.as_secs_f64();
                    last_speed_calc_time = now;
                    last_speed_calc_bytes = bytes_copied;
                    speed
                } else {
                    // 使用全局平均速率
                    let total_elapsed = now.duration_since(start_time).as_secs_f64();
                    if total_elapsed > 0.0 {
                        (bytes_copied - offset) as f64 / total_elapsed
                    } else {
                        0.0
                    }
                };

                let remaining_bytes = total_size.saturating_sub(bytes_copied);
                let eta = if speed > 0.0 {
                    remaining_bytes as f64 / speed
                } else {
                    0.0
                };

                let _ = progress_tx.send(CopyProgress {
                    bytes_copied,
                    total_bytes: total_size,
                    percent,
                    speed_bytes_per_sec: speed,
                    eta_seconds: eta,
                    phase: "复制中".to_string(),
                });

                last_progress_bytes = bytes_copied;
            }
        }

        // 刷新缓冲区
        writer.flush().await.context("刷新目标文件失败")?;

        // 同步到磁盘
        writer.sync_all().await.context("同步目标文件到磁盘失败")?;

        let hash = format!("{:x}", hasher.finalize());
        let total_elapsed = start_time.elapsed().as_secs_f64();

        info!(
            bytes_copied,
            elapsed_secs = format!("{:.1}", total_elapsed),
            sha256 = %hash,
            "流式复制完成"
        );

        // 最终进度
        let avg_speed = if total_elapsed > 0.0 {
            (bytes_copied - offset) as f64 / total_elapsed
        } else {
            0.0
        };
        let _ = progress_tx.send(CopyProgress {
            bytes_copied,
            total_bytes: total_size,
            percent: 100.0,
            speed_bytes_per_sec: avg_speed,
            eta_seconds: 0.0,
            phase: "复制完成".to_string(),
        });

        Ok((hash, bytes_copied))
    }
}
