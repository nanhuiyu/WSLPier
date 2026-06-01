use serde::{Deserialize, Serialize};

/// WSL 发行版状态
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DistroStatus {
    Running,
    Stopped,
    Installing,
    Exporting,
    Error,
}

impl std::fmt::Display for DistroStatus {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Running => write!(f, "Running"),
            Self::Stopped => write!(f, "Stopped"),
            Self::Installing => write!(f, "Installing"),
            Self::Exporting => write!(f, "Exporting"),
            Self::Error => write!(f, "Error"),
        }
    }
}

/// WSL 版本
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum WslVersion {
    #[serde(rename = "1")]
    V1,
    #[serde(rename = "2")]
    V2,
}

impl WslVersion {
    pub fn as_int(&self) -> u8 {
        match self {
            Self::V1 => 1,
            Self::V2 => 2,
        }
    }
}

impl std::fmt::Display for WslVersion {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.as_int())
    }
}

/// WSL 发行版信息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WslDistro {
    /// 发行版名称
    pub name: String,
    /// 运行状态
    pub status: DistroStatus,
    /// WSL 版本
    pub wsl_version: WslVersion,
    /// 是否为默认发行版
    pub is_default: bool,
    /// 内核版本
    pub kernel_version: String,
    /// 默认用户
    pub default_user: String,
    /// VHDX 文件路径
    pub vhdx_path: String,
    /// VHDX 文件大小（字节）
    pub vhdx_size_bytes: u64,
    /// VHDX 实际使用大小（字节）
    pub vhdx_actual_bytes: u64,
    /// 是否为 Docker Desktop 管理的特殊发行版
    pub is_docker_managed: bool,
    /// 发行版类型（Ubuntu, Debian 等）
    pub distro_type: String,
}

/// 状态变化事件
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StatusChangeEvent {
    pub distro_name: String,
    pub old_status: DistroStatus,
    pub new_status: DistroStatus,
}

/// 在线可安装的发行版信息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OnlineDistro {
    /// 安装标识名（如 Ubuntu-24.04）
    pub name: String,
    /// 友好显示名（如 Ubuntu 24.04 LTS）
    pub friendly_name: String,
}

/// 系统信息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemInfo {
    pub wsl_version: String,
    pub wsl_available: bool,
    pub hyperv_enabled: bool,
    pub total_memory_gb: f64,
    pub available_memory_gb: f64,
}
