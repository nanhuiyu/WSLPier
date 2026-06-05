use tauri::{
    AppHandle, Emitter, Manager,
    tray::{MouseButton, TrayIconEvent},
    menu::{Menu, MenuItem},
};
use tracing::info;

/// 创建系统托盘菜单
pub fn setup_tray(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    // 构建右键菜单
    let show = MenuItem::with_id(app, "show", "显示主窗口", true, None::<&str>)?;
    let shutdown_all = MenuItem::with_id(app, "shutdown_all", "关闭所有 WSL", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&show, &shutdown_all, &quit])?;

    // 获取已配置的托盘图标
    let tray = app.tray_by_id("main-tray");
    if let Some(tray) = tray {
        tray.set_menu(Some(menu))?;
        tray.set_tooltip(Some("WSL Pier"))?;

        // 监听菜单事件
        let app_handle = app.clone();
        tray.on_menu_event(move |_app, event| {
            match event.id().as_ref() {
                "show" => {
                    if let Some(window) = app_handle.get_webview_window("main") {
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
                "shutdown_all" => {
                    let handle = app_handle.clone();
                    tauri::async_runtime::spawn(async move {
                        if let Err(e) = crate::wsl::WslCommand::shutdown_all().await {
                            tracing::error!("托盘: 关闭所有 WSL 失败: {}", e);
                        } else {
                            if let Some(window) = handle.get_webview_window("main") {
                                let _ = window.emit("wsl://status-change", serde_json::json!({
                                    "distro_name": "",
                                    "old_status": "running",
                                    "new_status": "stopped"
                                }));
                            }
                        }
                    });
                }
                "quit" => {
                    app_handle.exit(0);
                }
                _ => {}
            }
        });

        // 双击托盘图标显示/隐藏窗口
        let app_handle = app.clone();
        tray.on_tray_icon_event(move |_tray, event| {
            if let TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } = event
            {
                if let Some(window) = app_handle.get_webview_window("main") {
                    if window.is_visible().unwrap_or(false) {
                        let _ = window.hide();
                    } else {
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
            }
        });

        info!("系统托盘初始化完成");
    }

    Ok(())
}
