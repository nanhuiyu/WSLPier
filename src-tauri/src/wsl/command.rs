use super::parser;
use super::types::*;
use crate::process::HiddenProcess;
use anyhow::{Context, Result};
use std::path::PathBuf;
use tokio_util::sync::CancellationToken;
use tracing::info;

/// WSL 命令封装
///
/// 所有与 wsl.exe 的交互都通过此结构体进行。
/// 内部使用 HiddenProcess 确保不会弹出控制台窗口。
pub struct WslCommand;

/// wsl.exe 的标准路径
const WSL_EXE: &str = "wsl.exe";

impl WslCommand {
    // ================================================================
    // 查询操作
    // ================================================================

    /// 获取所有发行版列表（含状态、版本等详细信息）
    ///
    /// 执行: `wsl -l -v`
    /// 输出: UTF-16LE 编码，需要特殊解析
    pub async fn list_distros() -> Result<Vec<WslDistro>> {
        info!("获取 WSL 发行版列表");

        let (stdout, _stderr, _exit_code) =
            HiddenProcess::exec_raw(WSL_EXE, &["-l", "-v"]).await?;

        // wsl -l -v 即使成功也可能返回非零退出码
        // 我们主要依赖 stdout 内容来判断
        let parsed = parser::parse_distro_list(&stdout)?;

        // 为每个发行版补充静态信息（不会触发启动）
        let mut distros = Vec::new();
        for p in parsed {
            let vhdx_path = Self::find_vhdx_path(&p.name).unwrap_or_default();
            let (vhdx_size, vhdx_actual) = Self::get_vhdx_size(&vhdx_path).await;
            let distro_type = parser::guess_distro_type(&p.name);
            let is_docker_managed = Self::is_docker_managed_distro(&p.name);

            // 仅对运行中的发行版查询内核版本和用户，避免自动启动已停止的发行版
            let (kernel_version, default_user) = if p.status == DistroStatus::Running {
                let k = Self::get_kernel_version(&p.name).await.unwrap_or_default();
                let u = Self::get_default_user(&p.name).await.unwrap_or_else(|_| "root".to_string());
                (k, u)
            } else {
                (String::new(), String::new())
            };

            distros.push(WslDistro {
                name: p.name,
                status: p.status,
                wsl_version: p.wsl_version,
                is_default: p.is_default,
                kernel_version,
                default_user,
                vhdx_path,
                vhdx_size_bytes: vhdx_size,
                vhdx_actual_bytes: vhdx_actual,
                is_docker_managed,
                distro_type,
            });
        }

        info!(count = distros.len(), "获取到发行版列表");
        Ok(distros)
    }

    /// 检查 WSL 是否可用
    pub async fn is_wsl_available() -> bool {
        HiddenProcess::exec_ok(WSL_EXE, &["--status"])
            .await
            .unwrap_or(false)
    }

    /// 获取 WSL 版本信息
    pub async fn get_wsl_version() -> String {
        match HiddenProcess::exec_raw(WSL_EXE, &["--version"]).await {
            Ok((stdout, stderr, exit_code)) => {
                let raw = if !stdout.is_empty() { stdout } else { stderr };
                let decoded = parser::decode_wsl_output(&raw).trim().to_string();
                if exit_code == 0 && !decoded.is_empty() {
                    decoded
                } else if !decoded.is_empty() {
                    decoded
                } else {
                    "未知".to_string()
                }
            }
            Err(_) => "未知".to_string(),
        }
    }

    /// 判断是否为 Docker Desktop 管理的内部 WSL 发行版。
    ///
    /// 这些发行版看起来像普通 WSL，但生命周期由 Docker Desktop 管理。
    /// 普通迁移/克隆/注销可能导致 Docker Desktop 状态不一致。
    pub fn is_docker_managed_distro(name: &str) -> bool {
        matches!(name, "docker-desktop" | "docker-desktop-data")
    }

    // ================================================================
    // 控制操作
    // ================================================================

    /// 启动指定发行版（不注入 keep-alive）。
    ///
    /// 执行: `wsl -d <name> -e echo ready`
    /// 发行版在无活跃进程后按 WSL 默认行为终止。
    /// 用于 systemd 禁用状态下的启动。
    pub async fn start(name: &str) -> Result<()> {
        info!(name, "启动发行版");

        let output = HiddenProcess::exec(WSL_EXE, &["-d", name, "-e", "echo", "ready"])
            .await
            .with_context(|| format!("启动发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("启动发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, "发行版启动成功");
        Ok(())
    }

    /// 启动指定发行版并注入 keep-alive 前台进程。
    ///
    /// 使用 `tail -f /dev/null` 作为前台保活进程。
    /// `wsl.exe` 在 Windows 侧持续存在，WSL 认为发行版有活跃进程，
    /// 不会触发 15 秒闲置终止。
    ///
    /// 用户通过应用的"停止"/"强制终止"关闭发行版时，
    /// `tail -f /dev/null` 被终止，`wsl.exe` 随之退出。
    ///
    /// 用于 systemd 启用状态下的启动（配合 systemd 常驻服务实现双重保障）。
    pub async fn start_keepalive(name: &str) -> Result<()> {
        info!(name, "启动发行版（含 keep-alive）");

        // 1. 用轻量命令验证发行版可启动
        let check = HiddenProcess::exec(WSL_EXE, &["-d", name, "-e", "echo", "ready"])
            .await
            .with_context(|| format!("启动发行版 {} 失败", name))?;

        if !check.status.success() {
            let stderr = String::from_utf8_lossy(&check.stderr);
            anyhow::bail!("启动发行版 {} 失败: {}", name, stderr.trim());
        }

        // 2. 在后台 tokio 任务中持有一个前台 tail -f /dev/null 进程
        // 这个进程会在 WSL 内部一直运行，wsl.exe 在 Windows 侧持续存在。
        // 当用户通过"停止"/"强制终止"关闭发行版时，tail 被终止，任务退出。
        let name_owned = name.to_string();
        tokio::spawn(async move {
            let result = HiddenProcess::exec(
                WSL_EXE,
                &["-d", &name_owned, "-e", "tail", "-f", "/dev/null"],
            ).await;

            match result {
                Ok(output) => {
                    info!(
                        name = %name_owned,
                        exit_code = output.status.code(),
                        "keep-alive 进程退出"
                    );
                }
                Err(e) => {
                    info!(name = %name_owned, error = %e, "keep-alive 进程执行失败");
                }
            }
        });

        info!(name, "发行版启动成功（含 keep-alive）");
        Ok(())
    }

    /// 优雅关闭指定发行版
    ///
    /// 执行: `wsl -t <name>`
    /// 效果: 发送终止信号，允许进程优雅退出
    pub async fn shutdown(name: &str) -> Result<()> {
        info!(name, "关闭发行版");

        let output = HiddenProcess::exec(WSL_EXE, &["-t", name])
            .await
            .with_context(|| format!("关闭发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("关闭发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, "发行版关闭成功");
        Ok(())
    }

    /// 强制终止指定发行版
    ///
    /// 执行: `wsl --terminate <name>`
    /// 效果: 立即终止，不等待进程退出
    pub async fn terminate(name: &str) -> Result<()> {
        info!(name, "强制终止发行版");

        let output = HiddenProcess::exec(WSL_EXE, &["--terminate", name])
            .await
            .with_context(|| format!("终止发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("终止发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, "发行版已终止");
        Ok(())
    }

    /// 注销（删除）指定发行版
    ///
    /// 执行: `wsl --unregister <name>`
    /// 危险操作：会删除发行版的所有数据！
    pub async fn unregister(name: &str) -> Result<()> {
        info!(name, "注销发行版（危险操作）");

        let output = HiddenProcess::exec(WSL_EXE, &["--unregister", name])
            .await
            .with_context(|| format!("注销发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("注销发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, "发行版已注销");
        Ok(())
    }

    /// 注销（删除）指定发行版，带超时保护
    pub async fn unregister_with_timeout(name: &str, timeout_secs: u64) -> Result<()> {
        info!(name, timeout_secs, "注销发行版（带超时）");

        let output = HiddenProcess::exec_timeout(
            WSL_EXE,
            &["--unregister", name],
            std::time::Duration::from_secs(timeout_secs),
        )
        .await
        .with_context(|| format!("注销发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("注销发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, "发行版已注销");
        Ok(())
    }

    /// 设置默认发行版
    ///
    /// 执行: `wsl -s <name>`
    pub async fn set_default(name: &str) -> Result<()> {
        info!(name, "设置默认发行版");

        let output = HiddenProcess::exec(WSL_EXE, &["-s", name])
            .await
            .with_context(|| format!("设置默认发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("设置默认发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, "默认发行版设置成功");
        Ok(())
    }

    /// 关闭所有 WSL 发行版
    ///
    /// 执行: `wsl --shutdown`
    pub async fn shutdown_all() -> Result<()> {
        info!("关闭所有 WSL 发行版");

        let output = HiddenProcess::exec(WSL_EXE, &["--shutdown"])
            .await
            .context("关闭所有 WSL 失败")?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("关闭所有 WSL 失败: {}", stderr.trim());
        }

        info!("所有 WSL 发行版已关闭");
        Ok(())
    }

    /// 导入发行版（用于迁移后重新注册）
    ///
    /// 执行: `wsl --import <name> <install_path> <vhdx_path> --vhd`
    pub async fn import(name: &str, install_path: &str, vhdx_path: &str) -> Result<()> {
        info!(name, install_path, vhdx_path, "导入发行版");

        let output = HiddenProcess::exec(
            WSL_EXE,
            &["--import", name, install_path, vhdx_path, "--vhd"],
        )
        .await
        .with_context(|| format!("导入发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("导入发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, "发行版导入成功");
        Ok(())
    }

    /// 原地导入 VHDX 文件（注册已有 ext4.vhdx，不复制文件）
    ///
    /// 执行: `wsl --import-in-place <name> <vhdx_path>`
    pub async fn import_in_place(name: &str, vhdx_path: &str) -> Result<()> {
        info!(name, vhdx_path, "原地导入发行版");

        let output = HiddenProcess::exec(
            WSL_EXE,
            &["--import-in-place", name, vhdx_path],
        )
        .await
        .with_context(|| format!("原地导入发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("原地导入发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, "发行版原地导入成功");
        Ok(())
    }

    /// 原地导入 VHDX 文件，带超时保护
    pub async fn import_in_place_with_timeout(name: &str, vhdx_path: &str, timeout_secs: u64) -> Result<()> {
        info!(name, vhdx_path, timeout_secs, "原地导入发行版（带超时）");

        let output = HiddenProcess::exec_timeout(
            WSL_EXE,
            &["--import-in-place", name, vhdx_path],
            std::time::Duration::from_secs(timeout_secs),
        )
        .await
        .with_context(|| format!("原地导入发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("原地导入发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, "发行版原地导入成功");
        Ok(())
    }

    /// 导出发行版到 tar 文件
    ///
    /// 执行: `wsl --export <name> <output_path>`
    pub async fn export_distro(name: &str, output_path: &str) -> Result<()> {
        info!(name, output_path, "导出发行版");

        let output = HiddenProcess::exec(WSL_EXE, &["--export", name, output_path])
            .await
            .with_context(|| format!("导出发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("导出发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, output_path, "发行版导出成功");
        Ok(())
    }

    /// 导入发行版（从 tar 文件）
    ///
    /// 执行: `wsl --import <name> <install_path> <tar_path>`
    pub async fn import_from_tar(name: &str, install_path: &str, tar_path: &str) -> Result<()> {
        info!(name, install_path, tar_path, "从 tar 导入发行版");

        let output = HiddenProcess::exec(
            WSL_EXE,
            &["--import", name, install_path, tar_path],
        )
        .await
        .with_context(|| format!("导入发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("导入发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, "发行版导入成功");
        Ok(())
    }

    /// 导出发行版到 tar 文件，支持取消
    pub async fn export_distro_cancellable(
        name: &str,
        output_path: &str,
        cancel_token: CancellationToken,
    ) -> Result<()> {
        info!(name, output_path, "导出发行版（可取消）");

        let output = HiddenProcess::exec_cancellable(
            WSL_EXE,
            &["--export", name, output_path],
            cancel_token,
        )
        .await
        .with_context(|| format!("导出发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("导出发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, output_path, "发行版导出成功");
        Ok(())
    }

    /// 导入发行版（从 tar 文件），支持取消
    pub async fn import_from_tar_cancellable(
        name: &str,
        install_path: &str,
        tar_path: &str,
        cancel_token: CancellationToken,
    ) -> Result<()> {
        info!(name, install_path, tar_path, "从 tar 导入发行版（可取消）");

        let output = HiddenProcess::exec_cancellable(
            WSL_EXE,
            &["--import", name, install_path, tar_path],
            cancel_token,
        )
        .await
        .with_context(|| format!("导入发行版 {} 失败", name))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("导入发行版 {} 失败: {}", name, stderr.trim());
        }

        info!(name, "发行版导入成功");
        Ok(())
    }

    // ================================================================
    // 信息查询
    // ================================================================

    /// 查找发行版的 VHDX 文件路径
    ///
    /// 通过 Windows 注册表查询:
    /// HKCU\Software\Microsoft\Windows\CurrentVersion\Lxss\<guid>
    /// 其中 DistributionName 匹配发行版名，BasePath 为 VHDX 所在目录
    fn find_vhdx_path(name: &str) -> Result<String> {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::enums::KEY_READ;
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let lxss = hkcu.open_subkey_with_flags(
            "Software\\Microsoft\\Windows\\CurrentVersion\\Lxss",
            KEY_READ,
        ).context("无法打开 Lxss 注册表项（WSL 可能未安装）")?;

        // 遍历所有发行版子项
        for subkey_name in lxss.enum_keys().filter_map(|k| k.ok()) {
            if let Ok(subkey) = lxss.open_subkey_with_flags(&subkey_name, KEY_READ) {
                let distro_name: String = subkey
                    .get_value("DistributionName")
                    .unwrap_or_default();

                if distro_name == name {
                    let base_path: String = subkey
                        .get_value("BasePath")
                        .unwrap_or_default();

                    if !base_path.is_empty() {
                        // WSL2: VHDX 在 BasePath/ext4.vhdx
                        let vhdx = PathBuf::from(&base_path).join("ext4.vhdx");
                        if vhdx.exists() {
                            return Ok(vhdx.to_string_lossy().to_string());
                        }
                        // 回退：返回 BasePath 本身（可能是 WSL1 的目录）
                        return Ok(base_path);
                    }
                }
            }
        }

        // 未找到，静默返回空（不输出警告，避免轮询噪音）
        Ok(String::new())
    }

    /// 获取 VHDX 文件大小
    async fn get_vhdx_size(path: &str) -> (u64, u64) {
        if path.is_empty() {
            return (0, 0);
        }

        match std::fs::metadata(path) {
            Ok(metadata) => {
                let allocated = metadata.len();
                // 注意: 获取实际使用量需要解析 VHDX 内部结构
                // 这里先用 allocated 作为近似值
                (allocated, allocated)
            }
            Err(_) => (0, 0),
        }
    }

    /// 获取发行版内核版本
    /// 注意：对已停止的发行版调用会触发启动
    pub async fn get_kernel_version(name: &str) -> Result<String> {
        let output = HiddenProcess::exec_string(
            WSL_EXE,
            &["-d", name, "-e", "uname", "-r"],
        )
        .await?;

        Ok(output.trim().to_string())
    }

    /// 获取发行版默认用户
    /// 注意：对已停止的发行版调用会触发启动
    pub async fn get_default_user(name: &str) -> Result<String> {
        // 尝试读取 /etc/passwd 来确定默认用户
        // 或者使用 wsl -d <name> -e whoami
        let output = HiddenProcess::exec_string(
            WSL_EXE,
            &["-d", name, "-e", "whoami"],
        )
        .await?;

        Ok(output.trim().to_string())
    }

    // ================================================================
    // 在线发行版
    // ================================================================

    /// 获取微软商店中可安装的发行版列表
    ///
    /// 执行 `wsl --list --online`，输出为 UTF-16LE 编码的两列：
    /// NAME 和 FRIENDLY NAME
    pub async fn get_online_distros() -> Result<Vec<OnlineDistro>> {
        info!("获取在线可安装发行版列表");

        let (stdout, _stderr, exit_code) = HiddenProcess::exec_raw(
            WSL_EXE,
            &["--list", "--online"],
        )
        .await
        .context("执行 wsl --list --online 失败")?;

        if exit_code != 0 {
            anyhow::bail!("wsl --list --online 返回错误码: {}", exit_code);
        }

        let text = parser::decode_wsl_output(&stdout);
        let distros = Self::parse_online_distros(&text);
        info!(count = distros.len(), "获取到在线可安装发行版");
        Ok(distros)
    }

    /// 解析 `wsl --list --online` 的输出
    ///
    /// 格式: NAME 和 FRIENDLY NAME 之间用两个以上空格对齐
    fn parse_online_distros(text: &str) -> Vec<OnlineDistro> {
        let mut distros = Vec::new();

        for line in text.lines().skip(1) {
            let line = line.trim();
            if line.is_empty() {
                continue;
            }

            // 找第一个连续双空格的位置，以此分割 name 和 friendly_name
            if let Some(idx) = line.find("  ") {
                let name = line[..idx].trim();
                let friendly = line[idx..].trim();
                if !name.is_empty() && !friendly.is_empty() {
                    distros.push(OnlineDistro {
                        name: name.to_string(),
                        friendly_name: friendly.to_string(),
                    });
                }
            }
        }

        distros
    }

    /// 安装指定发行版
    ///
    /// 执行 `wsl --install -d <name> --no-launch`
    /// 使用 `--no-launch` 避免安装后尝试启动交互式 shell（在无窗口进程中会失败）。
    pub async fn install_distro(name: &str) -> Result<()> {
        info!(name, "安装发行版");

        let output = HiddenProcess::exec(
            WSL_EXE,
            &["--install", "-d", name, "--no-launch"],
        )
        .await
        .with_context(|| format!("执行安装命令失败: {}", name))?;

        if !output.status.success() {
            // 解码 stderr（可能是 UTF-16LE）
            let stderr_raw = &output.stderr;
            let stderr = if stderr_raw.len() >= 2 && stderr_raw.len() % 2 == 0 {
                let u16_vec: Vec<u16> = stderr_raw
                    .chunks_exact(2)
                    .map(|c| u16::from_le_bytes([c[0], c[1]]))
                    .collect();
                String::from_utf16(&u16_vec).unwrap_or_else(|_| String::from_utf8_lossy(stderr_raw).to_string())
            } else {
                String::from_utf8_lossy(stderr_raw).to_string()
            };

            let stderr_trimmed = stderr.trim();

            // 特殊错误码处理
            if stderr_trimmed.contains("ALREADY_EXISTS") {
                anyhow::bail!("发行版 {} 已经安装过了", name);
            }
            if stderr_trimmed.contains("0x80070005") || stderr_trimmed.contains("AccessDenied") {
                anyhow::bail!("安装发行版需要管理员权限，请以管理员身份运行 WSL Pier");
            }

            anyhow::bail!("安装发行版 {} 失败: {}", name, stderr_trimmed);
        }

        info!(name, "发行版安装命令已执行");
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_online_distros() {
        let text = "NAME                            FRIENDLY NAME\n\nUbuntu                          Ubuntu\nUbuntu-24.04                    Ubuntu 24.04 LTS\nDebian                          Debian GNU/Linux\nkali-linux                      Kali Linux Rolling\n";
        let distros = WslCommand::parse_online_distros(text);
        assert_eq!(distros.len(), 4);
        assert_eq!(distros[0].name, "Ubuntu");
        assert_eq!(distros[0].friendly_name, "Ubuntu");
        assert_eq!(distros[1].name, "Ubuntu-24.04");
        assert_eq!(distros[1].friendly_name, "Ubuntu 24.04 LTS");
        assert_eq!(distros[2].name, "Debian");
        assert_eq!(distros[2].friendly_name, "Debian GNU/Linux");
        assert_eq!(distros[3].name, "kali-linux");
        assert_eq!(distros[3].friendly_name, "Kali Linux Rolling");
    }

    #[test]
    fn test_parse_online_distros_empty() {
        let text = "NAME                            FRIENDLY NAME\n";
        let distros = WslCommand::parse_online_distros(text);
        assert_eq!(distros.len(), 0);
    }
}
