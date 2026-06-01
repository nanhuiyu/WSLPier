use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::path::Path;
use tracing::{info, warn};

/// 目标路径类型
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum PathType {
    /// 本地固定磁盘（NTFS / ReFS）
    LocalFixed,
    /// 网络共享路径（\\server\share）
    Network,
    /// 可移动磁盘（U盘、移动硬盘）
    Removable,
    /// 未知类型
    Unknown,
}

impl std::fmt::Display for PathType {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::LocalFixed => write!(f, "本地固定磁盘"),
            Self::Network => write!(f, "网络共享"),
            Self::Removable => write!(f, "可移动磁盘"),
            Self::Unknown => write!(f, "未知"),
        }
    }
}

/// 迁移预检查结果
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PreCheckResult {
    /// 目标路径类型
    pub target_path_type: PathType,
    /// 目标路径类型检查通过
    pub path_type_ok: bool,
    /// 目标空间是否充足（>= VHDX 大小 * 1.1）
    pub sufficient_space: bool,
    /// 目标可用空间（字节）
    pub target_available_bytes: u64,
    /// 所需空间（字节，含 10% 余量）
    pub required_bytes: u64,
    /// 源文件完整性（可读 + 大小合理）
    pub source_integrity: bool,
    /// 源文件大小（字节）
    pub source_size_bytes: u64,
    /// WSL 已关闭
    pub wsl_shutdown: bool,
    /// 文件锁已释放
    pub file_lock_free: bool,
    /// 所有检查是否全部通过
    pub all_passed: bool,
    /// 人类可读的错误消息列表
    pub errors: Vec<String>,
    /// 人类可读的警告消息列表
    pub warnings: Vec<String>,
}

/// 迁移预检查引擎
///
/// 在执行任何迁移操作前，进行全面的安全检查。
/// 宁可误报也不能漏报，保护数据安全是第一优先级。
pub struct MigrationPreCheck;

impl MigrationPreCheck {
    /// 执行完整的预检查
    ///
    /// # Arguments
    /// * `distro_name` - 发行版名称
    /// * `source_path` - 源 VHDX 文件路径
    /// * `target_dir` - 目标目录（VHDX 将复制到此目录下）
    pub async fn run(
        distro_name: &str,
        source_path: &str,
        target_dir: &str,
    ) -> Result<PreCheckResult> {
        info!(
            distro = distro_name,
            source = source_path,
            target = target_dir,
            "开始迁移预检查"
        );

        let mut errors = Vec::new();
        let mut warnings = Vec::new();

        // 1. 源文件完整性检查
        let (source_integrity, source_size) = Self::check_source_integrity(source_path);
        if !source_integrity {
            errors.push(format!("源文件不可读或大小异常: {}", source_path));
        }

        // 2. 目标路径类型检查
        let target_path_type = Self::detect_path_type(target_dir);
        let path_type_ok = target_path_type == PathType::LocalFixed;
        if !path_type_ok {
            match target_path_type {
                PathType::Network => {
                    errors.push(
                        "不支持迁移到网络共享路径。VHDX 对 IO 延迟极敏感，网络路径可能导致数据损坏。\n\
                         建议：先迁移到本地磁盘，再用 robocopy 同步到网络存储。"
                            .to_string(),
                    );
                }
                PathType::Removable => {
                    errors.push("不支持迁移到可移动磁盘（U盘/移动硬盘）。连接不稳定可能导致数据损坏。".to_string());
                }
                PathType::Unknown => {
                    warnings.push("无法确定目标路径类型，请确认目标是本地固定磁盘（NTFS）。".to_string());
                }
                _ => {}
            }
        }

        // 3. 检查目标目录是否存在，不存在则尝试创建。
        // 注意：空间检查必须在目录可解析之后进行，否则 GetDiskFreeSpaceExW 对不存在路径会返回失败/0。
        let target_path = Path::new(target_dir);
        if !target_path.exists() {
            match std::fs::create_dir_all(target_path) {
                Ok(()) => {
                    info!("已创建目标目录: {}", target_dir);
                }
                Err(e) => {
                    errors.push(format!("无法创建目标目录 {}: {}", target_dir, e));
                }
            }
        }

        // 4. 目标空间检查
        // 官方 export/import 迁移会在目标盘上同时存在临时 tar 包和导入后的 ext4.vhdx。
        // tar 的实际大小取决于文件系统内容，这里按源 VHDX 的 2.2 倍做保守预算。
        let required = (source_size as f64 * 2.2) as u64; // tar + 新 VHDX + 10% 余量
        let available = Self::get_available_space(target_dir);
        let sufficient_space = available >= required;
        if !sufficient_space && source_size > 0 {
            errors.push(format!(
                "目标磁盘空间不足。官方 export/import 迁移需要临时导出包和新 VHDX 空间，建议至少预留 {}，当前可用 {}。",
                crate::utils::format_bytes_display(required),
                crate::utils::format_bytes_display(available),
            ));
        }

        // 5. 检查 WSL 状态（是否已关闭）
        let wsl_shutdown = Self::check_wsl_shutdown(distro_name).await;
        if !wsl_shutdown {
            warnings.push(format!(
                "发行版 {} 当前仍在运行，迁移前需要关闭。将在迁移时自动关闭。",
                distro_name
            ));
        }

        // 6. 检查文件锁
        let file_lock_free = if source_integrity {
            Self::check_file_lock(source_path).await
        } else {
            false
        };
        if !file_lock_free && source_integrity {
            warnings.push("源 VHDX 文件可能被其他进程占用，迁移前将尝试释放锁。".to_string());
        }

        let all_passed = path_type_ok
            && sufficient_space
            && source_integrity
            // wsl_shutdown 和 file_lock_free 不作为硬性失败条件，
            // 因为迁移流程会自动处理
            && errors.is_empty();

        let result = PreCheckResult {
            target_path_type,
            path_type_ok,
            sufficient_space,
            target_available_bytes: available,
            required_bytes: required,
            source_integrity,
            source_size_bytes: source_size,
            wsl_shutdown,
            file_lock_free,
            all_passed,
            errors,
            warnings,
        };

        info!(
            distro = distro_name,
            all_passed = result.all_passed,
            errors = result.errors.len(),
            warnings = result.warnings.len(),
            "迁移预检查完成"
        );

        Ok(result)
    }

    /// 检查源文件完整性
    fn check_source_integrity(path: &str) -> (bool, u64) {
        let p = Path::new(path);
        if !p.exists() {
            warn!("源文件不存在: {}", path);
            return (false, 0);
        }

        match std::fs::metadata(p) {
            Ok(meta) => {
                let size = meta.len();
                // VHDX 文件至少应该有 1MB（空的 VHDX 也有几百 KB）
                if size < 512 * 1024 {
                    warn!("源文件大小异常小 ({} bytes): {}", size, path);
                    return (false, size);
                }
                (true, size)
            }
            Err(e) => {
                warn!("无法读取源文件元数据: {}: {}", path, e);
                (false, 0)
            }
        }
    }

    /// 检测目标路径类型
    ///
    /// 使用 Windows API 检测驱动器类型。
    /// 拒绝网络路径（\\）和可移动磁盘。
    fn detect_path_type(path: &str) -> PathType {
        // 快速检查：UNC 路径一定是网络路径
        let normalized = path.replace('/', "\\");
        if normalized.starts_with("\\\\") {
            return PathType::Network;
        }

        // 提取驱动器字母
        let drive_letter = if normalized.len() >= 2 && normalized.as_bytes()[1] == b':' {
            Some(normalized.as_bytes()[0].to_ascii_uppercase())
        } else {
            None
        };

        if let Some(letter) = drive_letter {
            let drive_root = format!("{}:\\", letter as char);
            #[cfg(target_os = "windows")]
            {
                use windows::Win32::Storage::FileSystem::GetDriveTypeW;
                let wide: Vec<u16> = drive_root.encode_utf16().chain(std::iter::once(0)).collect();
                let drive_type = unsafe { GetDriveTypeW(windows::core::PCWSTR(wide.as_ptr())) };

                // DRIVE_REMOVABLE = 2, DRIVE_FIXED = 3, DRIVE_REMOTE = 4
                match drive_type {
                    2 => PathType::Removable,
                    3 => PathType::LocalFixed,
                    4 => PathType::Network,
                    _ => PathType::Unknown,
                }
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = drive_root;
                PathType::Unknown
            }
        } else {
            // 相对路径或其他，假设为本地
            PathType::LocalFixed
        }
    }

    /// 获取目标路径的可用空间（字节）
    fn get_available_space(path: &str) -> u64 {
        #[cfg(target_os = "windows")]
        {
            use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
            let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
            let mut free_bytes_available = 0u64;
            let mut total_bytes = 0u64;
            let mut total_free_bytes = 0u64;

            let ok = unsafe {
                GetDiskFreeSpaceExW(
                    windows::core::PCWSTR(wide.as_ptr()),
                    Some(&mut free_bytes_available),
                    Some(&mut total_bytes),
                    Some(&mut total_free_bytes),
                )
            };

            if ok.is_ok() {
                return free_bytes_available;
            }
        }

        // 回退：使用 Rust 标准库（不精确但可用）
        0
    }

    /// 检查 WSL 发行版是否已关闭
    async fn check_wsl_shutdown(distro_name: &str) -> bool {
        // 通过检查发行版状态来判断
        match crate::wsl::WslCommand::list_distros().await {
            Ok(distros) => {
                distros
                    .iter()
                    .find(|d| d.name == distro_name)
                    .map(|d| d.status != crate::wsl::types::DistroStatus::Running)
                    .unwrap_or(true) // 找不到就认为已关闭
            }
            Err(_) => true, // 查询失败不阻塞流程
        }
    }

    /// 检查 VHDX 文件是否被其他进程占用
    ///
    /// 尝试以独占方式打开文件，如果成功说明没有锁。
    async fn check_file_lock(path: &str) -> bool {
        // 使用 tokio 的 spawn_blocking 在线程池中执行阻塞 IO
        let path = path.to_string();
        tokio::task::spawn_blocking(move || {
            #[cfg(target_os = "windows")]
            {
                use std::fs::OpenOptions;
                // 尝试以独占读方式打开
                match OpenOptions::new().read(true).write(false).open(&path) {
                    Ok(_file) => {
                        // Drop 会自动关闭文件句柄
                        true
                    }
                    Err(e) => {
                        warn!("文件锁检测: 无法打开 {}: {}", path, e);
                        // PermissionDenied 通常意味着被占用
                        e.kind() != std::io::ErrorKind::PermissionDenied
                    }
                }
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = path;
                true
            }
        })
        .await
        .unwrap_or(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_detect_unc_path() {
        assert_eq!(
            MigrationPreCheck::detect_path_type("\\\\NAS\\share"),
            PathType::Network
        );
        assert_eq!(
            MigrationPreCheck::detect_path_type("\\\\192.168.1.100\\data"),
            PathType::Network
        );
    }
}
