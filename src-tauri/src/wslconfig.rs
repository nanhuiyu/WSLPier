//! .wslconfig 文件管理
//!
//! 读取和修改 %UserProfile%\.wslconfig 中的全局 WSL2 设置，
//! 重点关注 vmIdleTimeout（VM 闲置自动关闭超时）。

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tracing::info;

/// WSL 全局配置
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WslConfig {
    /// VM 闲置超时（毫秒），None 表示未设置（使用 WSL 默认值 60000）
    pub vm_idle_timeout: Option<u64>,
}

impl Default for WslConfig {
    fn default() -> Self {
        Self {
            vm_idle_timeout: None,
        }
    }
}

/// 获取 .wslconfig 文件路径 (%UserProfile%\.wslconfig)
fn wslconfig_path() -> Result<PathBuf> {
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .context("无法获取用户目录")?;
    Ok(PathBuf::from(home).join(".wslconfig"))
}

/// 解析 .wslconfig 文件，提取 [wsl2] 段的 vmIdleTimeout
pub fn read_wslconfig() -> Result<WslConfig> {
    let path = wslconfig_path()?;

    if !path.exists() {
        info!(".wslconfig 文件不存在: {:?}", path);
        return Ok(WslConfig::default());
    }

    let content = fs::read_to_string(&path)
        .with_context(|| format!("读取 .wslconfig 失败: {:?}", path))?;

    let config = parse_wslconfig(&content);
    Ok(config)
}

/// 解析 .wslconfig 内容
fn parse_wslconfig(content: &str) -> WslConfig {
    let mut config = WslConfig::default();
    let mut in_wsl2_section = false;

    for line in content.lines() {
        let trimmed = line.trim();

        // 检测段头
        if trimmed.eq_ignore_ascii_case("[wsl2]") {
            in_wsl2_section = true;
            continue;
        }
        // 遇到新段则退出 wsl2 段
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            in_wsl2_section = false;
            continue;
        }

        if in_wsl2_section {
            if let Some((key, value)) = parse_kv(trimmed) {
                if key.eq_ignore_ascii_case("vmidletimeout") {
                    config.vm_idle_timeout = value.trim().parse::<u64>().ok();
                }
            }
        }
    }

    config
}

/// 解析 key=value
fn parse_kv(line: &str) -> Option<(String, String)> {
    // 跳过注释
    if line.starts_with('#') || line.starts_with(';') || line.is_empty() {
        return None;
    }
    let eq_pos = line.find('=')?;
    let key = line[..eq_pos].trim().to_string();
    let value = line[eq_pos + 1..].trim().to_string();
    // 去掉引号
    let value = value.trim_matches('"').to_string();
    Some((key, value))
}

/// 将 vmIdleTimeout 写入 .wslconfig
///
/// 如果文件不存在，创建新文件。
/// 如果 [wsl2] 段已存在 vmIdleTimeout，更新它。
/// 如果 [wsl2] 段存在但没有 vmIdleTimeout，追加。
/// 如果 [wsl2] 段不存在，追加整个段。
pub fn write_vm_idle_timeout(timeout_ms: Option<u64>) -> Result<()> {
    let path = wslconfig_path()?;
    info!("写入 vmIdleTimeout={:?} 到 {:?}", timeout_ms, path);

    let original = if path.exists() {
        fs::read_to_string(&path)
            .with_context(|| format!("读取 .wslconfig 失败: {:?}", path))?
    } else {
        String::new()
    };

    let new_content = update_vm_idle_timeout(&original, timeout_ms);

    // 确保父目录存在
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).ok();
    }

    fs::write(&path, &new_content)
        .with_context(|| format!("写入 .wslconfig 失败: {:?}", path))?;

    info!(".wslconfig 已更新");
    Ok(())
}

/// 更新内容中的 vmIdleTimeout
fn update_vm_idle_timeout(content: &str, timeout_ms: Option<u64>) -> String {
    let lines: Vec<&str> = content.lines().collect();
    let mut result: Vec<String> = Vec::new();
    let mut in_wsl2_section = false;
    let mut found_wsl2_section = false;
    let mut found_key = false;
    for line in lines.iter() {
        let trimmed = line.trim();

        if trimmed.eq_ignore_ascii_case("[wsl2]") {
            in_wsl2_section = true;
            found_wsl2_section = true;
            result.push(line.to_string());
            continue;
        }

        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            // 在离开 wsl2 段之前，如果没找到 key 且需要写入，插入
            if in_wsl2_section && !found_key {
                if let Some(val) = timeout_ms {
                    result.push(format!("vmIdleTimeout={}", val));
                }
                found_key = true;
            }
            in_wsl2_section = false;
            result.push(line.to_string());
            continue;
        }

        if in_wsl2_section {
            if let Some((key, _)) = parse_kv(trimmed) {
                if key.eq_ignore_ascii_case("vmidletimeout") {
                    found_key = true;
                    // 替换或删除这一行
                    if let Some(val) = timeout_ms {
                        // 保留注释前缀（如果有）
                        result.push(format!("vmIdleTimeout={}", val));
                    }
                    // 如果 timeout_ms 为 None，跳过此行（删除）
                    continue;
                }
            }
        }

        result.push(line.to_string());
        // (wsl2_section_insert_idx removed; logic handled above)
    }

    // 处理尾部情况：如果 wsl2 段是文件最后一段
    if in_wsl2_section && !found_key {
        if let Some(val) = timeout_ms {
            result.push(format!("vmIdleTimeout={}", val));
        }
    }

    // 如果整个文件中没有 [wsl2] 段
    if !found_wsl2_section {
        if timeout_ms.is_some() {
            // 确保前面有换行
            if !result.is_empty() {
                let last = result.last().map(|s| s.as_str()).unwrap_or("");
                if !last.trim().is_empty() {
                    result.push(String::new());
                }
            }
            result.push("[wsl2]".to_string());
            result.push(format!("vmIdleTimeout={}", timeout_ms.unwrap()));
        }
    }

    // 确保文件以换行符结尾
    let mut output = result.join("\n");
    if !output.ends_with('\n') {
        output.push('\n');
    }
    output
}

/// 将 vmIdleTimeout 设为 0（禁用闲置自动关闭）
pub fn disable_idle_shutdown() -> Result<()> {
    write_vm_idle_timeout(Some(0))
}

/// 恢复默认 vmIdleTimeout（删除配置项，让 WSL 使用默认的 60000ms）
pub fn reset_idle_timeout() -> Result<()> {
    write_vm_idle_timeout(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_empty() {
        let config = parse_wslconfig("");
        assert_eq!(config.vm_idle_timeout, None);
    }

    #[test]
    fn test_parse_vm_idle_timeout() {
        let content = "[wsl2]\nmemory=4GB\nvmIdleTimeout=0\nprocessors=2\n";
        let config = parse_wslconfig(content);
        assert_eq!(config.vm_idle_timeout, Some(0));
    }

    #[test]
    fn test_parse_case_insensitive() {
        let content = "[wsl2]\nvmidletimeout=120000\n";
        let config = parse_wslconfig(content);
        assert_eq!(config.vm_idle_timeout, Some(120000));
    }

    #[test]
    fn test_update_existing() {
        let content = "[wsl2]\nmemory=4GB\nvmIdleTimeout=60000\nprocessors=2\n";
        let result = update_vm_idle_timeout(content, Some(0));
        assert!(result.contains("vmIdleTimeout=0"));
        assert!(result.contains("memory=4GB"));
        assert!(result.contains("processors=2"));
        // 确保没有旧值
        assert!(!result.contains("vmIdleTimeout=60000"));
    }

    #[test]
    fn test_update_add_to_existing_section() {
        let content = "[wsl2]\nmemory=4GB\nprocessors=2\n";
        let result = update_vm_idle_timeout(content, Some(0));
        assert!(result.contains("vmIdleTimeout=0"));
        assert!(result.contains("[wsl2]"));
    }

    #[test]
    fn test_update_create_new_section() {
        let content = "";
        let result = update_vm_idle_timeout(content, Some(0));
        assert!(result.contains("[wsl2]"));
        assert!(result.contains("vmIdleTimeout=0"));
    }

    #[test]
    fn test_update_remove_key() {
        let content = "[wsl2]\nmemory=4GB\nvmIdleTimeout=0\nprocessors=2\n";
        let result = update_vm_idle_timeout(content, None);
        assert!(!result.contains("vmIdleTimeout"));
        assert!(result.contains("memory=4GB"));
        assert!(result.contains("processors=2"));
    }

    #[test]
    fn test_update_with_other_sections() {
        let content = "[wsl2]\nmemory=4GB\nvmIdleTimeout=60000\n\n[experimental]\nsparseVhd=true\n";
        let result = update_vm_idle_timeout(content, Some(0));
        assert!(result.contains("vmIdleTimeout=0"));
        assert!(result.contains("[experimental]"));
        assert!(result.contains("sparseVhd=true"));
    }
}
