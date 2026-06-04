//! 发行版内 /etc/wsl.conf 管理
//!
//! 使用 `wsl.exe -d <distro> -u root` 在发行版内以 root 身份读写，
//! 避免依赖 `\\wsl.localhost` 的权限和可用性差异。

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use tracing::info;

use crate::process::HiddenProcess;

const WSL_EXE: &str = "wsl.exe";

/// 发行版 /etc/wsl.conf 中与用户相关的配置
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DistroWslConf {
    /// systemd 是否启用
    pub systemd: bool,
}

impl Default for DistroWslConf {
    fn default() -> Self {
        Self { systemd: false }
    }
}

/// 读取发行版的 /etc/wsl.conf，解析 systemd 状态。
///
/// 注意：这会启动目标发行版以读取配置，但不弹出黑窗口。
pub async fn read_distro_wsl_conf(distro_name: &str) -> Result<DistroWslConf> {
    info!(distro_name, "读取发行版 /etc/wsl.conf");

    let output = HiddenProcess::exec(
        WSL_EXE,
        &[
            "-d",
            distro_name,
            "-u",
            "root",
            "--",
            "sh",
            "-lc",
            "cat /etc/wsl.conf 2>/dev/null || true",
        ],
    )
    .await
    .with_context(|| format!("读取发行版 {} 的 /etc/wsl.conf 失败", distro_name))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        anyhow::bail!("读取发行版 {} 的 /etc/wsl.conf 失败: {}", distro_name, stderr.trim());
    }

    let content = String::from_utf8_lossy(&output.stdout).to_string();
    let systemd = parse_wsl_conf_systemd(&content);
    Ok(DistroWslConf { systemd })
}

/// 解析 /etc/wsl.conf 中的 systemd=true
fn parse_wsl_conf_systemd(content: &str) -> bool {
    let mut in_boot_section = false;
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.eq_ignore_ascii_case("[boot]") {
            in_boot_section = true;
            continue;
        }
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            in_boot_section = false;
            continue;
        }
        if in_boot_section {
            if let Some((key, value)) = parse_kv(trimmed) {
                if key.eq_ignore_ascii_case("systemd") {
                    return value.eq_ignore_ascii_case("true");
                }
            }
        }
    }
    false
}

/// 解析 key=value
fn parse_kv(line: &str) -> Option<(String, String)> {
    if line.starts_with('#') || line.starts_with(';') || line.is_empty() {
        return None;
    }
    let eq_pos = line.find('=')?;
    let key = line[..eq_pos].trim().to_string();
    let value = line[eq_pos + 1..].trim().to_string();
    let value = value.trim_matches('"').to_string();
    Some((key, value))
}

/// 设置发行版的 systemd 状态。
///
/// 以 root 用户写入 /etc/wsl.conf。调用方仍需提示用户重启 WSL 才能生效。
pub async fn set_distro_systemd(distro_name: &str, enabled: bool) -> Result<()> {
    info!(distro_name, enabled, "设置发行版 systemd");

    let current = read_distro_wsl_conf_raw(distro_name).await?;
    let new_content = update_systemd_in_conf(&current, enabled);

    let output = HiddenProcess::exec_with_stdin(
        WSL_EXE,
        &[
            "-d",
            distro_name,
            "-u",
            "root",
            "--",
            "sh",
            "-lc",
            "cat > /etc/wsl.conf",
        ],
        new_content.as_bytes(),
    )
    .await
    .with_context(|| format!("写入发行版 {} 的 /etc/wsl.conf 失败", distro_name))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        anyhow::bail!("写入发行版 {} 的 /etc/wsl.conf 失败: {}", distro_name, stderr.trim());
    }

    info!(distro_name, enabled, "发行版 systemd 已更新");
    Ok(())
}

async fn read_distro_wsl_conf_raw(distro_name: &str) -> Result<String> {
    let output = HiddenProcess::exec(
        WSL_EXE,
        &[
            "-d",
            distro_name,
            "-u",
            "root",
            "--",
            "sh",
            "-lc",
            "cat /etc/wsl.conf 2>/dev/null || true",
        ],
    )
    .await
    .with_context(|| format!("读取发行版 {} 的 /etc/wsl.conf 失败", distro_name))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        anyhow::bail!("读取发行版 {} 的 /etc/wsl.conf 失败: {}", distro_name, stderr.trim());
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

/// 更新 /etc/wsl.conf 中的 systemd 设置
fn update_systemd_in_conf(content: &str, enabled: bool) -> String {
    let lines: Vec<&str> = content.lines().collect();
    let mut result: Vec<String> = Vec::new();
    let mut in_boot_section = false;
    let mut found_boot_section = false;
    let mut found_systemd_key = false;

    for line in lines.iter() {
        let trimmed = line.trim();

        if trimmed.eq_ignore_ascii_case("[boot]") {
            in_boot_section = true;
            found_boot_section = true;
            result.push(line.to_string());
            continue;
        }

        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            if in_boot_section && !found_systemd_key {
                result.push(format!("systemd={}", enabled));
            }
            in_boot_section = false;
            result.push(line.to_string());
            continue;
        }

        if in_boot_section {
            if let Some((key, _)) = parse_kv(trimmed) {
                if key.eq_ignore_ascii_case("systemd") {
                    found_systemd_key = true;
                    result.push(format!("systemd={}", enabled));
                    continue;
                }
            }
        }

        result.push(line.to_string());
    }

    // 文件末尾的 [boot] 段
    if in_boot_section && !found_systemd_key {
        result.push(format!("systemd={}", enabled));
    }

    // 整个文件没有 [boot] 段
    if !found_boot_section {
        if !result.is_empty() {
            let last = result.last().map(|s| s.as_str()).unwrap_or("");
            if !last.trim().is_empty() {
                result.push(String::new());
            }
        }
        result.push("[boot]".to_string());
        result.push(format!("systemd={}", enabled));
    }

    let mut output = result.join("\n");
    if !output.ends_with('\n') {
        output.push('\n');
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_empty() {
        assert!(!parse_wsl_conf_systemd(""));
    }

    #[test]
    fn test_parse_systemd_true() {
        let content = "[boot]\nsystemd=true\n";
        assert!(parse_wsl_conf_systemd(content));
    }

    #[test]
    fn test_parse_systemd_false() {
        let content = "[boot]\nsystemd=false\n";
        assert!(!parse_wsl_conf_systemd(content));
    }

    #[test]
    fn test_parse_no_boot_section() {
        let content = "[automount]\nenabled=true\n";
        assert!(!parse_wsl_conf_systemd(content));
    }

    #[test]
    fn test_update_add_systemd() {
        let content = "[boot]\ncommand=service docker start\n";
        let result = update_systemd_in_conf(content, true);
        assert!(result.contains("systemd=true"));
        assert!(result.contains("command=service docker start"));
    }

    #[test]
    fn test_update_change_systemd() {
        let content = "[boot]\nsystemd=false\n";
        let result = update_systemd_in_conf(content, true);
        assert!(result.contains("systemd=true"));
        assert!(!result.contains("systemd=false"));
    }

    #[test]
    fn test_update_create_boot_section() {
        let content = "[automount]\nenabled=true\n";
        let result = update_systemd_in_conf(content, true);
        assert!(result.contains("[boot]"));
        assert!(result.contains("systemd=true"));
        assert!(result.contains("[automount]"));
    }

    #[test]
    fn test_update_disable_systemd() {
        let content = "[boot]\nsystemd=true\n";
        let result = update_systemd_in_conf(content, false);
        assert!(result.contains("systemd=false"));
    }
}
