use tauri::{command, Manager};

/// 最小化主窗口
#[command]
pub async fn window_minimize(app: tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "找不到 main 窗口".to_string())?;
    window.minimize().map_err(|e| e.to_string())
}

/// 切换最大化/还原
#[command]
pub async fn window_toggle_maximize(app: tauri::AppHandle) -> Result<bool, String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "找不到 main 窗口".to_string())?;

    let maximized = window.is_maximized().map_err(|e| e.to_string())?;
    if maximized {
        window.unmaximize().map_err(|e| e.to_string())?;
        Ok(false)
    } else {
        window.maximize().map_err(|e| e.to_string())?;
        Ok(true)
    }
}

/// 关闭按钮行为：根据前端设置决定隐藏到托盘或退出应用
#[command]
pub async fn window_close(app: tauri::AppHandle, minimize_to_tray: bool) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "找不到 main 窗口".to_string())?;

    if minimize_to_tray {
        window.hide().map_err(|e| e.to_string())?;
    } else {
        app.exit(0);
    }

    Ok(())
}

/// 显示主窗口
#[command]
pub async fn window_show(app: tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "找不到 main 窗口".to_string())?;
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())?;
    Ok(())
}
