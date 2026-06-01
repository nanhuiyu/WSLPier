use super::types::*;
use anyhow::{Context, Result};
use regex::Regex;
use tracing::{debug, warn};

/// 解析 `wsl -l -v` 的输出
///
/// ## 关键技术细节
///
/// `wsl.exe -l -v` 的输出是 **UTF-16LE** 编码，带大量空字节填充。
/// 例如 "Ubuntu" 实际存储为: `U\0b\0u\0n\0t\0u\0\0\0`
///
/// 由于我们通过 `HiddenProcess::exec()` 获得的是原始字节，
/// 需要用 UTF-16LE 解码，而不是 UTF-8。
///
/// ## 输出格式示例
///
/// ```text
///   NAME            STATE           VERSION
/// * Ubuntu-22.04    Running         2
///   Debian          Stopped         2
///   Arch            Stopped         1
/// ```
///
/// - `*` 表示默认发行版
/// - 列之间用空格对齐（不是 tab）
pub fn parse_distro_list(raw_output: &[u8]) -> Result<Vec<ParsedDistro>> {
    // 尝试 UTF-16LE 解码（wsl.exe 的标准输出格式）
    let text = try_decode_utf16le(raw_output);

    debug!(len = text.len(), "解码后的 wsl -l -v 输出:\n{}", text);

    let mut distros = Vec::new();

    // 跳过标题行（第一行通常是 "  NAME            STATE           VERSION"）
    let lines: Vec<&str> = text.lines().collect();
    if lines.is_empty() {
        return Ok(distros);
    }

    for line in lines.iter().skip(1) {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }

        match parse_distro_line(line) {
            Ok(distro) => distros.push(distro),
            Err(e) => {
                warn!(line, error = %e, "跳过无法解析的行");
            }
        }
    }

    debug!(count = distros.len(), "解析到发行版数量");
    Ok(distros)
}

/// 解析单行发行版信息
fn parse_distro_line(line: &str) -> Result<ParsedDistro> {
    // 检查是否为默认发行版（以 * 开头）
    let (is_default, line) = if line.starts_with('*') {
        (true, line[1..].trim())
    } else {
        (false, line.trim())
    };

    // 用多个连续空格分割
    // 格式: "NAME    STATE    VERSION"
    let re = Regex::new(r"\s{2,}").context("创建正则失败")?;
    let parts: Vec<&str> = re.splitn(line, 3).collect();

    if parts.len() < 3 {
        anyhow::bail!("行格式不正确，期望至少 3 列: '{}'", line);
    }

    let name = parts[0].trim().to_string();
    let status_str = parts[1].trim();
    let version_str = parts[2].trim();

    let status = match status_str.to_lowercase().as_str() {
        "running" => DistroStatus::Running,
        "stopped" => DistroStatus::Stopped,
        "installing" => DistroStatus::Installing,
        "exporting" => DistroStatus::Exporting,
        _ => {
            warn!(status = status_str, "未知状态，标记为 Error");
            DistroStatus::Error
        }
    };

    let wsl_version = match version_str {
        "1" => WslVersion::V1,
        "2" => WslVersion::V2,
        _ => {
            warn!(version = version_str, "未知版本，默认为 WSL2");
            WslVersion::V2
        }
    };

    Ok(ParsedDistro {
        name,
        status,
        wsl_version,
        is_default,
    })
}

/// 解析后的发行版原始信息（仅来自 wsl -l -v）
#[derive(Debug)]
pub struct ParsedDistro {
    pub name: String,
    pub status: DistroStatus,
    pub wsl_version: WslVersion,
    pub is_default: bool,
}

/// 解码 wsl.exe 输出。
///
/// 部分 wsl.exe 命令在中文 Windows 上会输出 UTF-16LE，
/// 直接按 UTF-8 解码会出现大量乱码方框。
pub fn decode_wsl_output(raw: &[u8]) -> String {
    try_decode_utf16le(raw)
}

/// 尝试用 UTF-16LE 解码字节数组
///
/// wsl.exe 输出是 UTF-16LE 编码。如果解码失败，回退到 UTF-8。
fn try_decode_utf16le(raw: &[u8]) -> String {
    // 确保字节数是偶数
    if raw.len() >= 2 && raw.len() % 2 == 0 {
        // 尝试 UTF-16LE 解码
        let u16_vec: Vec<u16> = raw
            .chunks_exact(2)
            .map(|chunk| u16::from_le_bytes([chunk[0], chunk[1]]))
            .collect();

        if let Ok(text) = String::from_utf16(&u16_vec) {
            // 检查是否包含大量 null 字符（说明是 UTF-16LE）
            let null_count = text.chars().filter(|&c| c == '\0').count();
            if null_count < text.len() / 4 {
                return text;
            }
        }
    }

    // 回退到 UTF-8
    String::from_utf8_lossy(raw).to_string()
}

/// 解析 `wsl -l` 的发行版名称列表（简单模式，只返回名称）
pub fn parse_distro_names(raw_output: &[u8]) -> Vec<String> {
    let text = try_decode_utf16le(raw_output);
    text.lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty() && l != "Windows Subsystem for Linux Distributions:")
        .collect()
}

/// 解析发行版详细信息（从 wsl -d <name> -e cat /etc/os-release 获取）
pub fn parse_os_release(content: &str) -> (String, String) {
    let mut name = String::new();
    let mut pretty_name = String::new();

    for line in content.lines() {
        if let Some(value) = parse_env_line(line, "ID") {
            name = value;
        }
        if let Some(value) = parse_env_line(line, "PRETTY_NAME") {
            pretty_name = value;
        }
    }

    (name, pretty_name)
}

fn parse_env_line(line: &str, key: &str) -> Option<String> {
    let prefix = format!("{}=", key);
    if let Some(rest) = line.strip_prefix(&prefix) {
        // 去掉引号
        Some(rest.trim_matches('"').to_string())
    } else {
        None
    }
}

/// 解析 VHDX 文件信息
/// 从 `wsl -l -v` 无法直接获取，需要查询注册表或文件系统
pub fn guess_distro_type(name: &str) -> String {
    let lower = name.to_lowercase();
    if lower.contains("ubuntu") {
        "Ubuntu".to_string()
    } else if lower.contains("debian") {
        "Debian".to_string()
    } else if lower.contains("kali") {
        "Kali".to_string()
    } else if lower.contains("arch") {
        "Arch Linux".to_string()
    } else if lower.contains("opensuse") || lower.contains("suse") {
        "openSUSE".to_string()
    } else if lower.contains("fedora") {
        "Fedora".to_string()
    } else if lower.contains("alpine") {
        "Alpine".to_string()
    } else if lower.contains("oracle") {
        "Oracle Linux".to_string()
    } else {
        "Linux".to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_distro_line_running() {
        let line = "* Ubuntu-22.04    Running         2";
        let distro = parse_distro_line(line).unwrap();
        assert_eq!(distro.name, "Ubuntu-22.04");
        assert_eq!(distro.status, DistroStatus::Running);
        assert_eq!(distro.wsl_version, WslVersion::V2);
        assert!(distro.is_default);
    }

    #[test]
    fn test_parse_distro_line_stopped() {
        let line = "  Debian          Stopped         2";
        let distro = parse_distro_line(line).unwrap();
        assert_eq!(distro.name, "Debian");
        assert_eq!(distro.status, DistroStatus::Stopped);
        assert!(!distro.is_default);
    }

    #[test]
    fn test_guess_distro_type() {
        assert_eq!(guess_distro_type("Ubuntu-22.04"), "Ubuntu");
        assert_eq!(guess_distro_type("kali-linux"), "Kali");
        assert_eq!(guess_distro_type("MyCustomDistro"), "Linux");
    }
}
