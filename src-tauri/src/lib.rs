pub mod commands;
pub mod migration;
pub mod network;
pub mod process;
pub mod tray;
pub mod utils;
pub mod wsl;
pub mod wsl_conf;
pub mod wslconfig;

use tauri::Manager;
use tracing_subscriber::{fmt, EnvFilter};

/// 初始化日志系统
fn init_logging() {
    // 默认只输出 WARN 以上，减少终端噪音
    // 开发调试时可通过 RUST_LOG=debug 环境变量开启详细日志
    fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| EnvFilter::new("warn")),
        )
        .with_target(false)
        .with_thread_ids(false)
        .with_file(false)
        .with_line_number(false)
        .compact()
        .init();
}

/// 构建 Tauri 应用
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    init_logging();
    tracing::info!("WSL Pier 启动中...");

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--silent"]),
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // 重复启动时，显示已有窗口并置顶
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .setup(|app| {
            // 初始化系统托盘
            if let Err(e) = tray::setup_tray(app.handle()) {
                tracing::error!("系统托盘初始化失败: {}", e);
            }

            Ok(())
        })
        // 关闭行为由前端根据设置决定（最小化到托盘 或 直接退出）
        .invoke_handler(tauri::generate_handler![
            commands::get_distros,
            commands::start_distro,
            commands::shutdown_distro,
            commands::terminate_distro,
            commands::unregister_distro,
            commands::set_default_distro,
            commands::shutdown_all,
            commands::get_distro_details,
            commands::open_terminal,
            commands::open_vscode,
            commands::open_explorer,
            commands::export_distro,
            commands::import_distro_from_tar,
            commands::clone_distro,
            commands::window_minimize,
            commands::window_toggle_maximize,
            commands::window_close,
            commands::window_show,
            commands::get_system_info,
            commands::migrate_distro,
            commands::cancel_migration,
            commands::get_resumable_migrations,
            commands::get_health_check,
            commands::get_distro_ports,
            commands::get_portproxy_rules,
            commands::add_portproxy,
            commands::delete_portproxy,
            commands::is_elevated,
            commands::check_port_in_use,
            commands::get_system_proxy,
            commands::sync_proxy_to_distro,
            commands::get_all_ports,
            commands::get_online_distros,
            commands::install_distro,
            commands::get_wsl_config,
            commands::set_vm_idle_timeout,
            commands::get_distro_systemd,
            commands::set_distro_systemd,
        ])
        .run(tauri::generate_context!())
        .expect("WSL Pier 运行失败");
}
