use anyhow::{Context, Result};
use sha2::{Digest, Sha256};
use tokio::io::AsyncReadExt;
use tracing::info;

/// 文件完整性校验器
///
/// 支持：
/// - SHA-256 哈希校验（大文件用分块读取，内存友好）
/// - 文件大小一致性检查
pub struct FileVerifier;

/// 校验缓冲区大小：1 MB
const VERIFY_BUFFER_SIZE: usize = 1024 * 1024;

impl FileVerifier {
    /// 计算文件的 SHA-256 哈希值
    ///
    /// 分块读取，内存占用恒定（约 1MB），适用于任意大文件。
    pub async fn sha256(path: &str) -> Result<String> {
        info!(path, "开始计算 SHA-256");

        let mut file = tokio::fs::File::open(path)
            .await
            .with_context(|| format!("无法打开文件进行校验: {}", path))?;

        let mut hasher = Sha256::new();
        let mut buffer = vec![0u8; VERIFY_BUFFER_SIZE];
        let mut total_read: u64 = 0;

        loop {
            let n = file.read(&mut buffer).await.context("读取文件失败")?;
            if n == 0 {
                break;
            }
            hasher.update(&buffer[..n]);
            total_read += n as u64;
        }

        let hash = format!("{:x}", hasher.finalize());

        info!(
            path,
            bytes = total_read,
            sha256 = %hash,
            "SHA-256 计算完成"
        );

        Ok(hash)
    }

    /// 验证两个文件的 SHA-256 是否一致
    pub async fn verify_match(source: &str, target: &str) -> Result<bool> {
        let source_hash = Self::sha256(source).await?;
        let target_hash = Self::sha256(target).await?;

        let matched = source_hash == target_hash;
        if matched {
            info!("SHA-256 校验通过: {}", source_hash);
        } else {
            tracing::error!(
                source_hash = %source_hash,
                target_hash = %target_hash,
                "SHA-256 校验失败！源和目标不一致"
            );
        }

        Ok(matched)
    }

    /// 验证文件大小一致性
    pub async fn verify_size(source: &str, target: &str) -> Result<bool> {
        let source_size = tokio::fs::metadata(source)
            .await
            .context("无法读取源文件大小")?
            .len();
        let target_size = tokio::fs::metadata(target)
            .await
            .context("无法读取目标文件大小")?
            .len();

        let matched = source_size == target_size;
        if !matched {
            tracing::error!(
                source_size,
                target_size,
                "文件大小不一致"
            );
        }

        Ok(matched)
    }

    /// 完整校验：SHA-256 + 文件大小
    pub async fn verify_full(source: &str, target: &str) -> Result<VerifyResult> {
        let size_ok = Self::verify_size(source, target).await?;
        let hash_ok = Self::verify_match(source, target).await?;

        Ok(VerifyResult {
            size_match: size_ok,
            hash_match: hash_ok,
            passed: size_ok && hash_ok,
        })
    }
}

/// 校验结果
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct VerifyResult {
    pub size_match: bool,
    pub hash_match: bool,
    pub passed: bool,
}
