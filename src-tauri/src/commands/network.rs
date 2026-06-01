use crate::network::{PortManager, ProxyConfig, ProxyManager};
use serde::Serialize;
use tauri::command;
use tracing::info;

/// 获取指定发行版的监听端口
#[command]
pub async fn get_distro_ports(distro_name: String) -> Result<Vec<crate::network::PortInfo>, String> {
    info!(distro = %distro_name, "IPC: get_distro_ports");
    PortManager::get_distro_ports(&distro_name)
        .await
        .map_err(|e| e.to_string())
}

/// 获取所有端口转发规则
#[command]
pub async fn get_portproxy_rules() -> Result<Vec<crate::network::PortProxyRule>, String> {
    info!("IPC: get_portproxy_rules");
    PortManager::get_portproxy_rules()
        .await
        .map_err(|e| e.to_string())
}

/// 添加端口转发规则（需要管理员权限）
#[command]
pub async fn add_portproxy(
    listen_port: u16,
    connect_address: String,
    connect_port: u16,
) -> Result<String, String> {
    info!(listen_port, connect_address = %connect_address, connect_port, "IPC: add_portproxy");
    if !PortManager::is_elevated().await {
        return Err("添加端口转发需要管理员权限。请以管理员身份运行 WSL Pier，或手动复制 netsh 命令到管理员终端执行。".to_string());
    }
    PortManager::add_portproxy(listen_port, &connect_address, connect_port)
        .await
        .map(|_| format!("已添加端口转发: {} → {}:{}", listen_port, connect_address, connect_port))
        .map_err(|e| e.to_string())
}

/// 删除端口转发规则（需要管理员权限）
#[command]
pub async fn delete_portproxy(listen_port: u16) -> Result<String, String> {
    info!(listen_port, "IPC: delete_portproxy");
    if !PortManager::is_elevated().await {
        return Err("删除端口转发需要管理员权限。请以管理员身份运行 WSL Pier。".to_string());
    }
    PortManager::delete_portproxy(listen_port)
        .await
        .map(|_| format!("已删除端口转发规则: {}", listen_port))
        .map_err(|e| e.to_string())
}

/// 检查当前进程是否具备管理员权限
#[command]
pub async fn is_elevated() -> Result<bool, String> {
    Ok(PortManager::is_elevated().await)
}

/// 检查 Windows 端口是否被占用
#[command]
pub async fn check_port_in_use(port: u16) -> Result<bool, String> {
    info!(port, "IPC: check_port_in_use");
    Ok(PortManager::check_port_in_use(port).await)
}

/// 获取 Windows 系统代理设置
#[command]
pub fn get_system_proxy() -> Result<ProxyConfig, String> {
    info!("IPC: get_system_proxy");
    ProxyManager::get_windows_proxy().map_err(|e| e.to_string())
}

/// 同步代理到 WSL 发行版
#[command]
pub async fn sync_proxy_to_distro(distro_name: String, proxy_config: ProxyConfig) -> Result<String, String> {
    info!(distro = %distro_name, "IPC: sync_proxy_to_distro");
    ProxyManager::sync_proxy_to_distro(&distro_name, &proxy_config)
        .await
        .map(|_| format!("代理已同步到 {}", distro_name))
        .map_err(|e| e.to_string())
}

/// 获取所有运行中发行版的端口汇总
#[command]
pub async fn get_all_ports() -> Result<Vec<DistroPortSummary>, String> {
    info!("IPC: get_all_ports");

    let distros = crate::wsl::WslCommand::list_distros()
        .await
        .map_err(|e| e.to_string())?;

    let mut summaries = Vec::new();

    for distro in distros.iter().filter(|d| d.status == crate::wsl::DistroStatus::Running) {
        let ports = PortManager::get_distro_ports(&distro.name)
            .await
            .unwrap_or_default();
        summaries.push(DistroPortSummary {
            distro_name: distro.name.clone(),
            ports,
        });
    }

    Ok(summaries)
}

/// 发行版端口汇总
#[derive(Debug, Clone, Serialize)]
pub struct DistroPortSummary {
    pub distro_name: String,
    pub ports: Vec<crate::network::PortInfo>,
}
