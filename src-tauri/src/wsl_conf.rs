//! 发行版内 /etc/wsl.conf 管理
//!
//! 通过 \\wsl.localhost\<distro>\etc\wsl.conf 路径直接读写，
//! 无需在 Linux 内使用 sudo。

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tracing::info;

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

/// 获取发行版的 /etc/wsl.conf 的 Windows 侧路径
fn distro_wsl_conf_path(distro_name: &str) -> PathBuf {
    PathBuf::from(format!(
        r"\\wsl.localhost\{}\etc\wsl.conf",
        distro_name
    ))
}

/// 读取发行版的 /etc/wsl.conf，解析 systemd 状态
pub fn read_distro_wsl_conf(distro_name: &str) -> Result<DistroWslConf> {
    let path = distro_wsl_conf_path(distro_name);
    info!("读取发行版 wsl.conf: {:?}", path);

    if !path.exists() {
        info!("发行版 {} 的 /etc/wsl.conf 不存在，使用默认配置", distro_name);
        return Ok(DistroWslConf::default());
    }

    let content = fs::read_to_string(&path)
        .with_context(|| format!("读取 {:?} 失败", path))?;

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

/// 设置发行版的 systemd 状态
///
/// 通过 Windows 文件系统路径直接写入 /etc/wsl.conf，
/// 然后调用方需要执行 `wsl --shutdown` 使配置生效。
pub fn set_distro_systemd(distro_name: &str, enabled: bool) -> Result<()> {
    let path = distro_wsl_conf_path(distro_name);
    info!(
        "设置发行版 {} systemd={}，路径: {:?}",
        distro_name, enabled, path
    );

    let original = if path.exists() {
        fs::read_to_string(&path)
            .with_context(|| format!("读取 {:?} 失败", path))?
    } else {
        String::new()
    };

    let new_content = update_systemd_in_conf(&original, enabled);
    fs::write(&path, &new_content)
        .with_context(|| format!("写入 {:?} 失败。请确认 WSL 发行版正在运行且路径可访问。", path))?;

    info!("发行版 {} systemd 已设置为 {}", distro_name, enabled);
    Ok(())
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
