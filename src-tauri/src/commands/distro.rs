use crate::wsl::{WslCommand, WslDistro};
use tauri::{command, AppHandle, Emitter};
use tracing::{error, info};

#[derive(Debug, Clone, serde::Serialize)]
pub struct CloneProgressEvent {
    pub phase: String,
    pub percent: f64,
    pub message: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct ExportProgressEvent {
    pub phase: String,
    pub percent: f64,
    pub message: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct ImportProgressEvent {
    pub phase: String,
    pub percent: f64,
    pub message: String,
    pub error: Option<String>,
}

/// 获取所有 WSL 发行版列表
#[command]
pub async fn get_distros() -> Result<Vec<WslDistro>, String> {
    info!("IPC: get_distros");
    WslCommand::list_distros()
        .await
        .map_err(|e| {
            error!("获取发行版列表失败: {}", e);
            e.to_string()
        })
}

/// 启动指定发行版（不注入 keep-alive）
#[command]
pub async fn start_distro(name: String) -> Result<String, String> {
    info!(name = %name, "IPC: start_distro");
    WslCommand::start(&name)
        .await
        .map(|_| format!("{} 已启动", name))
        .map_err(|e| {
            error!("启动发行版失败: {}", e);
            e.to_string()
        })
}

/// 启动指定发行版并注入 keep-alive 前台进程
#[command]
pub async fn start_distro_keepalive(name: String) -> Result<String, String> {
    info!(name = %name, "IPC: start_distro_keepalive");
    WslCommand::start_keepalive(&name)
        .await
        .map(|_| format!("{} 已启动（含 keep-alive）", name))
        .map_err(|e| {
            error!("启动发行版失败: {}", e);
            e.to_string()
        })
}

/// 关闭指定发行版
#[command]
pub async fn shutdown_distro(name: String) -> Result<String, String> {
    info!(name = %name, "IPC: shutdown_distro");
    WslCommand::shutdown(&name)
        .await
        .map(|_| format!("{} 已关闭", name))
        .map_err(|e| {
            error!("关闭发行版失败: {}", e);
            e.to_string()
        })
}

/// 强制终止指定发行版
#[command]
pub async fn terminate_distro(name: String) -> Result<String, String> {
    info!(name = %name, "IPC: terminate_distro");
    WslCommand::terminate(&name)
        .await
        .map(|_| format!("{} 已终止", name))
        .map_err(|e| {
            error!("终止发行版失败: {}", e);
            e.to_string()
        })
}

/// 注销指定发行版（危险操作）
#[command]
pub async fn unregister_distro(name: String) -> Result<String, String> {
    info!(name = %name, "IPC: unregister_distro");
    if WslCommand::is_docker_managed_distro(&name) {
        return Err("docker-desktop 是 Docker Desktop 管理的内部发行版，请优先使用 Docker Desktop 自带的数据位置与清理功能".to_string());
    }

    WslCommand::unregister(&name)
        .await
        .map(|_| format!("{} 已注销", name))
        .map_err(|e| {
            error!("注销发行版失败: {}", e);
            e.to_string()
        })
}

/// 设置默认发行版
#[command]
pub async fn set_default_distro(name: String) -> Result<String, String> {
    info!(name = %name, "IPC: set_default_distro");
    WslCommand::set_default(&name)
        .await
        .map(|_| format!("默认发行版已设置为 {}", name))
        .map_err(|e| {
            error!("设置默认发行版失败: {}", e);
            e.to_string()
        })
}

/// 关闭所有 WSL 发行版
#[command]
pub async fn shutdown_all() -> Result<String, String> {
    info!("IPC: shutdown_all");
    WslCommand::shutdown_all()
        .await
        .map(|_| "所有发行版已关闭".to_string())
        .map_err(|e| {
            error!("关闭所有发行版失败: {}", e);
            e.to_string()
        })
}

/// 按需获取发行版详细信息（内核版本、默认用户）
/// 注意：对已停止的发行版执行此命令会触发启动
#[command]
pub async fn get_distro_details(name: String) -> Result<(String, String), String> {
    info!(name = %name, "IPC: get_distro_details");
    let kernel = WslCommand::get_kernel_version(&name)
        .await
        .unwrap_or_default();
    let user = WslCommand::get_default_user(&name)
        .await
        .unwrap_or_else(|_| "root".to_string());
    Ok((kernel, user))
}

/// 用 Windows Terminal 打开发行版
/// 优先使用 wt.exe，不存在时回退到 cmd.exe
#[command]
pub async fn open_terminal(name: String) -> Result<String, String> {
    info!(name = %name, "IPC: open_terminal");

    // 尝试 Windows Terminal
    let wt_ok = crate::process::HiddenProcess::exec_ok(
        "cmd.exe",
        &["/c", "start", "", "wt.exe", "-d", &format!("~/."), "wsl.exe", "-d", &name],
    )
    .await
    .unwrap_or(false);

    if wt_ok {
        return Ok(format!("已在 Windows Terminal 中打开 {}", name));
    }

    // 回退到 cmd.exe
    crate::process::HiddenProcess::exec_ok(
        "cmd.exe",
        &["/c", "start", "", "wsl.exe", "-d", &name],
    )
    .await
    .map_err(|e| e.to_string())?;

    Ok(format!("已在 CMD 中打开 {}", name))
}

/// 用 VS Code Remote 打开发行版
#[command]
pub async fn open_vscode(name: String) -> Result<String, String> {
    info!(name = %name, "IPC: open_vscode");

    crate::process::HiddenProcess::exec_ok(
        "cmd.exe",
        &["/c", "start", "", "code", "--remote", &format!("wsl+{}", name)],
    )
    .await
    .map_err(|e| e.to_string())?;

    Ok(format!("已用 VS Code 打开 {}", name))
}

/// 用文件资源管理器打开发行版的文件系统
#[command]
pub async fn open_explorer(name: String) -> Result<String, String> {
    info!(name = %name, "IPC: open_explorer");

    crate::process::HiddenProcess::exec_ok(
        "cmd.exe",
        &["/c", "start", "", &format!("\\\\wsl$\\{}", name)],
    )
    .await
    .map_err(|e| e.to_string())?;

    Ok(format!("已打开 {} 的文件管理器", name))
}

/// 导出发行版到 tar 文件
#[command]
pub async fn export_distro(app: AppHandle, name: String, output_path: String) -> Result<String, String> {
    info!(name = %name, output_path = %output_path, "IPC: export_distro");

    let emit = |phase: &str, percent: f64, message: String, error: Option<String>| {
        let _ = app.emit("wsl://export-progress", ExportProgressEvent {
            phase: phase.to_string(),
            percent,
            message,
            error,
        });
    };

    emit("preparing", 5.0, "准备导出参数...".to_string(), None);
    emit("exporting", 20.0, format!("正在导出 {}...", name), None);

    let result = WslCommand::export_distro(&name, &output_path).await;
    if let Err(e) = result {
        let msg = format!("导出发行版失败: {}", e);
        error!("{}", msg);
        emit("failed", 20.0, msg.clone(), Some(msg.clone()));
        return Err(msg);
    }

    let done = format!("{} 已导出到 {}", name, output_path);
    emit("done", 100.0, done.clone(), None);
    Ok(done)
}

/// 从 tar 文件导入发行版
#[command]
pub async fn import_distro_from_tar(
    app: AppHandle,
    name: String,
    install_path: String,
    tar_path: String,
) -> Result<String, String> {
    info!(name = %name, install_path = %install_path, tar_path = %tar_path, "IPC: import_distro_from_tar");

    let emit = |phase: &str, percent: f64, message: String, error: Option<String>| {
        let _ = app.emit("wsl://import-progress", ImportProgressEvent {
            phase: phase.to_string(),
            percent,
            message,
            error,
        });
    };

    emit("preparing", 5.0, "准备导入参数...".to_string(), None);

    let trimmed_name = name.trim();
    let trimmed_install_path = install_path.trim();
    let trimmed_tar_path = tar_path.trim();

    if trimmed_name.is_empty() {
        return Err("发行版名称不能为空".to_string());
    }
    if WslCommand::is_docker_managed_distro(trimmed_name) {
        return Err("不能导入为 docker-desktop 或 docker-desktop-data，这些名称由 Docker Desktop 管理".to_string());
    }
    if trimmed_install_path.is_empty() {
        return Err("安装目录不能为空".to_string());
    }
    if trimmed_tar_path.is_empty() {
        return Err("tar 文件路径不能为空".to_string());
    }

    let existing = WslCommand::list_distros().await.map_err(|e| e.to_string())?;
    if existing.iter().any(|d| d.name.eq_ignore_ascii_case(trimmed_name)) {
        return Err(format!("发行版名称已存在: {}", trimmed_name));
    }

    let tar = std::path::PathBuf::from(trimmed_tar_path);
    if !tar.exists() || !tar.is_file() {
        return Err(format!("找不到 tar 文件: {}", trimmed_tar_path));
    }

    let install = std::path::PathBuf::from(trimmed_install_path);
    let created_install_dir = !install.exists();
    if install.exists() {
        let mut entries = std::fs::read_dir(&install)
            .map_err(|e| format!("无法读取安装目录 {}: {}", trimmed_install_path, e))?;
        if entries.next().is_some() {
            return Err(format!("安装目录必须为空: {}", trimmed_install_path));
        }
    } else {
        std::fs::create_dir_all(&install)
            .map_err(|e| format!("无法创建安装目录 {}: {}", trimmed_install_path, e))?;
    }

    emit("importing", 35.0, format!("正在导入 {}...", trimmed_name), None);
    if let Err(e) = WslCommand::import_from_tar(trimmed_name, trimmed_install_path, trimmed_tar_path).await {
        let msg = format!("导入发行版失败: {}", e);
        error!("{}", msg);
        if created_install_dir {
            let _ = tokio::fs::remove_dir_all(trimmed_install_path).await;
        }
        emit("failed", 35.0, msg.clone(), Some(msg.clone()));
        return Err(msg);
    }

    let done = format!("{} 已从 {} 导入到 {}", trimmed_name, trimmed_tar_path, trimmed_install_path);
    emit("done", 100.0, done.clone(), None);
    Ok(done)
}

/// 克隆发行版
///
/// 流程：检查目标路径 → 导出源发行版到临时文件 → 用新名称导入到目标目录 → 删除临时文件
#[command]
pub async fn clone_distro(
    app: AppHandle,
    source_name: String,
    new_name: String,
    target_parent_dir: String,
) -> Result<String, String> {
    info!(source = %source_name, new = %new_name, target_parent_dir = %target_parent_dir, "IPC: clone_distro");

    if WslCommand::is_docker_managed_distro(&source_name) {
        return Err("docker-desktop 是 Docker Desktop 管理的内部发行版，不建议用普通 WSL 克隆".to_string());
    }

    let emit = |phase: &str, percent: f64, message: String, error: Option<String>| {
        let _ = app.emit("wsl://clone-progress", CloneProgressEvent {
            phase: phase.to_string(),
            percent,
            message,
            error,
        });
    };

    emit("preparing", 5.0, "准备克隆参数...".to_string(), None);

    if new_name.trim().is_empty() {
        return Err("新发行版名称不能为空".to_string());
    }
    if target_parent_dir.trim().is_empty() {
        return Err("目标父目录不能为空".to_string());
    }

    let parent = std::path::PathBuf::from(&target_parent_dir);
    let normalized_parent = target_parent_dir.replace('/', "\\");
    if normalized_parent.starts_with("\\\\") {
        return Err("不支持克隆到网络共享路径，请选择本地固定磁盘".to_string());
    }

    let install_path = parent.join(&new_name);
    let install_path_str = install_path.to_string_lossy().to_string();

    if install_path.exists() {
        return Err(format!("目标安装目录已存在: {}", install_path_str));
    }

    emit("checking", 10.0, format!("检查目标路径: {}", install_path_str), None);
    std::fs::create_dir_all(&install_path)
        .map_err(|e| format!("无法创建目标安装目录 {}: {}", install_path_str, e))?;

    // 临时文件路径
    let temp_dir = std::env::temp_dir();
    let temp_tar = temp_dir.join(format!("wsl-clone-{}-{}.tar", new_name, chrono::Local::now().timestamp()));
    let temp_tar_str = temp_tar.to_string_lossy().to_string();

    // 1. 导出
    emit("exporting", 20.0, format!("正在导出 {}...", source_name), None);
    let export_result = WslCommand::export_distro(&source_name, &temp_tar_str).await;
    if let Err(e) = export_result {
        let msg = format!("克隆 - 导出失败: {}", e);
        error!("{}", msg);
        emit("failed", 20.0, msg.clone(), Some(msg.clone()));
        return Err(msg);
    }

    emit("importing", 65.0, format!("正在导入为 {}...", new_name), None);
    let result = WslCommand::import_from_tar(&new_name, &install_path_str, &temp_tar_str).await;

    // 3. 清理临时文件
    emit("cleaning", 95.0, "正在清理临时文件...".to_string(), None);
    if let Err(e) = tokio::fs::remove_file(&temp_tar_str).await {
        tracing::warn!("清理临时文件失败: {}", e);
    }

    // 4. 检查导入结果
    if let Err(e) = result {
        let msg = format!("克隆 - 导入失败: {}", e);
        error!("{}", msg);
        let _ = tokio::fs::remove_dir_all(&install_path_str).await;
        emit("failed", 95.0, msg.clone(), Some(msg.clone()));
        return Err(msg);
    }

    let done = format!("{} 已克隆为 {}，位置：{}", source_name, new_name, install_path_str);
    emit("done", 100.0, done.clone(), None);

    Ok(done)
}

/// 获取微软商店中可安装的发行版列表
#[command]
pub async fn get_online_distros() -> Result<Vec<crate::wsl::OnlineDistro>, String> {
    info!("IPC: get_online_distros");
    WslCommand::get_online_distros()
        .await
        .map_err(|e| {
            error!("获取在线发行版列表失败: {}", e);
            e.to_string()
        })
}

/// 安装指定发行版
#[command]
pub async fn install_distro(name: String) -> Result<String, String> {
    info!(name = %name, "IPC: install_distro");
    WslCommand::install_distro(&name)
        .await
        .map(|_| format!("{} 安装请求已提交，正在后台下载...", name))
        .map_err(|e| {
            error!("安装发行版失败: {}", e);
            e.to_string()
        })
}
