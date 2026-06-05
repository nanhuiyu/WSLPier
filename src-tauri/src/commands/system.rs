use crate::wsl::{SystemInfo, WslCommand};
use crate::wsl_conf::{DistroWslConf, read_distro_wsl_conf, set_distro_systemd as set_systemd_impl};
use serde::Serialize;
use tauri::command;
use tracing::info;

/// 获取系统信息
#[command]
pub async fn get_system_info() -> Result<SystemInfo, String> {
    info!("IPC: get_system_info");

    let wsl_available = WslCommand::is_wsl_available().await;
    let wsl_version = WslCommand::get_wsl_version().await;

    // 检测 Hyper-V 是否启用（通过检查 vmcompute 服务状态）
    let hyperv_enabled = check_hyperv_enabled().await;

    // 获取系统内存信息
    let (total_memory_gb, available_memory_gb) = get_memory_info();

    Ok(SystemInfo {
        wsl_version,
        wsl_available,
        hyperv_enabled,
        total_memory_gb,
        available_memory_gb,
    })
}

/// 检查 Hyper-V 是否启用
async fn check_hyperv_enabled() -> bool {
    #[cfg(target_os = "windows")]
    {
        use crate::process::HiddenProcess;
        // 检查 vmcompute 服务是否运行
        HiddenProcess::exec_ok(
            "sc",
            &["query", "vmcompute"],
        )
        .await
        .unwrap_or(false)
    }

    #[cfg(not(target_os = "windows"))]
    false
}

/// 获取系统内存信息（GB）
fn get_memory_info() -> (f64, f64) {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};

        unsafe {
            let mut mem_status = MEMORYSTATUSEX {
                dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
                ..Default::default()
            };

            if GlobalMemoryStatusEx(&mut mem_status).is_ok() {
                let total = mem_status.ullTotalPhys as f64 / (1024.0 * 1024.0 * 1024.0);
                let available = mem_status.ullAvailPhys as f64 / (1024.0 * 1024.0 * 1024.0);
                return (total, available);
            }
        }
    }

    (0.0, 0.0)
}

/// 发送系统通知
#[command]
pub fn send_notification(_title: String, _body: String) -> Result<(), String> {
    // 通知通过前端 JS API 直接发送，此命令保留作为备用
    Ok(())
}

/// 获取指定发行版的 systemd 状态
#[command]
pub async fn get_distro_systemd(distro_name: String) -> Result<DistroWslConf, String> {
    info!("IPC: get_distro_systemd({})", distro_name);
    read_distro_wsl_conf(&distro_name).await.map_err(|e| e.to_string())
}

/// 设置指定发行版的 systemd 启用状态
/// 启用 systemd 后，发行版内的常驻服务会保持实例运行，
/// 关闭终端后不会被 15 秒自动回收。
#[command]
pub async fn set_distro_systemd(distro_name: String, enabled: bool) -> Result<(), String> {
    info!("IPC: set_distro_systemd({}, {})", distro_name, enabled);
    set_systemd_impl(&distro_name, enabled).await.map_err(|e| e.to_string())
}

/// 健康检查单项结果
#[derive(Debug, Clone, Serialize)]
pub struct HealthItem {
    pub name: String,
    pub status: String, // "ok" | "warning" | "error"
    pub message: String,
}

/// 健康检查结果
#[derive(Debug, Clone, Serialize)]
pub struct HealthCheckResult {
    pub items: Vec<HealthItem>,
    pub all_ok: bool,
}

/// 执行系统健康检查
///
/// 检查项目：
/// - WSL 是否已安装
/// - Hyper-V / 虚拟机平台
/// - WSL 版本
/// - 各发行版 VHDX 可访问性
/// - 系统内存是否充足
#[command]
pub async fn get_health_check() -> Result<HealthCheckResult, String> {
    info!("IPC: get_health_check");

    let mut items = Vec::new();

    // 1. WSL 是否可用
    let wsl_available = WslCommand::is_wsl_available().await;
    items.push(HealthItem {
        name: "WSL 可用性".to_string(),
        status: if wsl_available { "ok".to_string() } else { "error".to_string() },
        message: if wsl_available {
            "WSL 已安装并可用".to_string()
        } else {
            "WSL 未安装或不可用，请先安装 Windows Subsystem for Linux".to_string()
        },
    });

    // 2. WSL 版本信息
    let wsl_ver = WslCommand::get_wsl_version().await;
    items.push(HealthItem {
        name: "WSL 版本".to_string(),
        status: if wsl_ver.contains("2.") { "ok".to_string() } else { "warning".to_string() },
        message: wsl_ver,
    });

    // 3. Hyper-V
    let hyperv = check_hyperv_enabled().await;
    items.push(HealthItem {
        name: "虚拟化平台".to_string(),
        status: if hyperv { "ok".to_string() } else { "warning".to_string() },
        message: if hyperv {
            "Hyper-V / 虚拟机平台已启用".to_string()
        } else {
            "未检测到 Hyper-V 服务运行。WSL2 需要虚拟机平台支持".to_string()
        },
    });

    // 4. 系统内存
    let (total_mem, avail_mem) = get_memory_info();
    let mem_status = if total_mem >= 4.0 { "ok" } else if total_mem >= 2.0 { "warning" } else { "error" };
    items.push(HealthItem {
        name: "系统内存".to_string(),
        status: mem_status.to_string(),
        message: format!(
            "总计 {:.1} GB，可用 {:.1} GB{}",
            total_mem,
            avail_mem,
            if total_mem < 4.0 { "。建议至少 4GB 内存以获得良好体验" } else { "" }
        ),
    });

    // 5. 发行版 VHDX 可访问性
    if wsl_available {
        match WslCommand::list_distros().await {
            Ok(distros) => {
                if distros.is_empty() {
                    items.push(HealthItem {
                        name: "发行版".to_string(),
                        status: "warning".to_string(),
                        message: "未检测到已安装的 WSL 发行版".to_string(),
                    });
                } else {
                    for distro in &distros {
                        let (vhdx_ok, msg) = if distro.vhdx_path.is_empty() {
                            (false, "未找到 VHDX 文件路径".to_string())
                        } else if std::path::Path::new(&distro.vhdx_path).exists() {
                            (true, format!("VHDX 文件可访问: {}", crate::utils::format_bytes_display(distro.vhdx_size_bytes)))
                        } else {
                            (false, format!("VHDX 文件不可访问: {}", distro.vhdx_path))
                        };
                        items.push(HealthItem {
                            name: format!("发行版 {}", distro.name),
                            status: if vhdx_ok { "ok".to_string() } else { "error".to_string() },
                            message: msg,
                        });

                        // systemd 状态（仅查询运行中的发行版，避免启动已停止的）
                        if distro.status == crate::wsl::DistroStatus::Running {
                            match crate::wsl_conf::read_distro_wsl_conf(&distro.name).await {
                                Ok(conf) => {
                                    items.push(HealthItem {
                                        name: format!("发行版 {} systemd", distro.name),
                                        status: if conf.systemd { "ok".to_string() } else { "warning".to_string() },
                                        message: if conf.systemd {
                                            "systemd 已启用，实例可在终端关闭后保持运行".to_string()
                                        } else {
                                            "systemd 未启用。建议在设置中启用以保持 WSL 后台常驻".to_string()
                                        },
                                    });
                                }
                                Err(_) => {
                                    items.push(HealthItem {
                                        name: format!("发行版 {} systemd", distro.name),
                                        status: "warning".to_string(),
                                        message: "无法读取 systemd 配置".to_string(),
                                    });
                                }
                            }
                        }
                    }
                }
            }
            Err(e) => {
                items.push(HealthItem {
                    name: "发行版列表".to_string(),
                    status: "error".to_string(),
                    message: format!("无法获取发行版列表: {}", e),
                });
            }
        }
    }

    let all_ok = items.iter().all(|i| i.status == "ok");

    Ok(HealthCheckResult { items, all_ok })
}
