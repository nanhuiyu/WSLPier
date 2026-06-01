use crate::process::HiddenProcess;
use anyhow::Result;
use serde::{Deserialize, Serialize};
use tracing::info;

/// 代理配置信息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProxyConfig {
    /// HTTP 代理
    pub http_proxy: String,
    /// HTTPS 代理
    pub https_proxy: String,
    /// 全局代理（all_proxy）
    pub all_proxy: String,
    /// 是否从 Windows 系统代理读取
    pub from_system: bool,
}

/// 代理管理器
pub struct ProxyManager;

/// WSL Pier 代理配置的标记注释
const MARKER_START: &str = "# >>> WSL Pier Proxy >>>";
const MARKER_END: &str = "# <<< WSL Pier Proxy <<<";

impl ProxyManager {
    /// 读取 Windows 系统代理设置
    ///
    /// 从注册表读取 Internet Explorer/WinINET 代理设置：
    /// HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings
    pub fn get_windows_proxy() -> Result<ProxyConfig> {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let internet = hkcu.open_subkey_with_flags(
            "Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings",
            winreg::enums::KEY_READ,
        );

        match internet {
            Ok(key) => {
                let proxy_enable: u32 = key.get_value("ProxyEnable").unwrap_or(0);
                let proxy_server: String = key.get_value("ProxyServer").unwrap_or_default();

                if proxy_enable != 0 && !proxy_server.is_empty() {
                    // 确保有 http:// 前缀
                    let proxy_url = if proxy_server.starts_with("http") {
                        proxy_server.clone()
                    } else {
                        format!("http://{}", proxy_server)
                    };

                    Ok(ProxyConfig {
                        http_proxy: proxy_url.clone(),
                        https_proxy: proxy_url.clone(),
                        all_proxy: proxy_url,
                        from_system: true,
                    })
                } else {
                    Ok(ProxyConfig {
                        http_proxy: String::new(),
                        https_proxy: String::new(),
                        all_proxy: String::new(),
                        from_system: true,
                    })
                }
            }
            Err(_) => Ok(ProxyConfig {
                http_proxy: String::new(),
                https_proxy: String::new(),
                all_proxy: String::new(),
                from_system: true,
            }),
        }
    }

    /// 将代理设置同步到指定 WSL 发行版
    ///
    /// 通过在 WSL 内写入 /etc/profile.d/proxy.sh 来设置代理环境变量。
    /// 使用标记块管理，只替换 WSL Pier 管理的段落，保留文件其余内容。
    pub async fn sync_proxy_to_distro(
        distro_name: &str,
        config: &ProxyConfig,
    ) -> Result<()> {
        info!(distro = %distro_name, "同步代理到发行版");

        if config.http_proxy.is_empty() {
            // 清除代理：只移除标记块，保留文件其余内容
            let cmd = Self::build_remove_script();
            let _ = HiddenProcess::exec(
                "wsl.exe",
                &["-d", distro_name, "-e", "bash", "-c", &cmd],
            )
            .await;
            info!(distro = %distro_name, "已清除代理配置（保留文件其他内容）");
            return Ok(());
        }

        // 获取 Windows 主机 IP（WSL2 中通过网关获取）
        let _host_ip = Self::get_wsl_host_ip(distro_name).await?;

        // 构建标记块内容
        let block = Self::build_marker_block(config);

        // 使用 bash 脚本管理标记块
        let cmd = Self::build_sync_script(&block);
        let output = HiddenProcess::exec(
            "wsl.exe",
            &["-d", distro_name, "-e", "bash", "-c", &cmd],
        )
        .await?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("同步代理失败: {}", stderr.trim());
        }

        info!(distro = %distro_name, "代理配置已同步");
        Ok(())
    }

    /// 构建标记块内容
    fn build_marker_block(config: &ProxyConfig) -> String {
        [
            MARKER_START,
            &format!("export http_proxy=\"{}\"", config.http_proxy),
            &format!("export https_proxy=\"{}\"", config.https_proxy),
            &format!("export all_proxy=\"{}\"", config.all_proxy),
            &format!("export HTTP_PROXY=\"{}\"", config.http_proxy),
            &format!("export HTTPS_PROXY=\"{}\"", config.https_proxy),
            &format!("export ALL_PROXY=\"{}\"", config.all_proxy),
            "export no_proxy=\"localhost,127.0.0.1,::1\"",
            "export NO_PROXY=\"localhost,127.0.0.1,::1\"",
            MARKER_END,
        ]
        .join("\n")
    }

    /// 构建同步脚本：替换或追加标记块
    ///
    /// 逻辑：
    /// 1. 文件不存在 → 创建文件，写入 shebang + 标记块
    /// 2. 文件存在且有旧标记块 → 用 awk 替换标记块
    /// 3. 文件存在但无标记块 → 追加标记块
    fn build_sync_script(block: &str) -> String {
        // 将标记块转义为 bash 单引号字符串内的安全形式
        let escaped = block.replace('\'', "'\\''");

        // 纯字符串拼接，避免 format! 与 awk/sed 中的 {} 冲突
        let mut s = String::new();
        s.push_str("FILE=/etc/profile.d/proxy.sh\n");
        s.push_str(&format!("MARKER_START='{}'\n", MARKER_START));
        s.push_str(&format!("MARKER_END='{}'\n", MARKER_END));
        s.push_str("if [ ! -f \"$FILE\" ]; then\n");
        s.push_str(&format!("  printf '%s\\n' '#!/bin/sh' '{}' > \"$FILE\"\n", escaped));
        s.push_str("elif grep -qF \"$MARKER_START\" \"$FILE\" 2>/dev/null; then\n");
        // 用 awk 替换标记块
        s.push_str(&format!(
            "  awk -v start=\"$MARKER_START\" -v end=\"$MARKER_END\" -v block='{}' '\n",
            escaped,
        ));
        s.push_str("    $0 ~ start { skip=1; printf \"%s\\n\", block; next }\n");
        s.push_str("    $0 ~ end { skip=0; next }\n");
        s.push_str("    !skip { print }\n");
        s.push_str("  ' \"$FILE\" > \"$FILE.tmp\" && sudo mv \"$FILE.tmp\" \"$FILE\"\n");
        s.push_str("else\n");
        s.push_str(&format!("  printf '%s\\n' '{}' >> \"$FILE\"\n", escaped));
        s.push_str("fi\n");
        s.push_str("sudo chmod 644 \"$FILE\"");
        s
    }

    /// 构建清除脚本：只移除标记块，保留文件其余内容
    fn build_remove_script() -> String {
        let mut s = String::new();
        s.push_str("FILE=/etc/profile.d/proxy.sh\n");
        s.push_str(&format!("MARKER_START='{}'\n", MARKER_START));
        s.push_str(&format!("MARKER_END='{}'\n", MARKER_END));
        s.push_str("if [ ! -f \"$FILE\" ]; then exit 0; fi\n");
        s.push_str("if grep -qF \"$MARKER_START\" \"$FILE\" 2>/dev/null; then\n");
        s.push_str("  awk -v start=\"$MARKER_START\" -v end=\"$MARKER_END\" '\n");
        s.push_str("    $0 ~ start { skip=1; next }\n");
        s.push_str("    $0 ~ end { skip=0; next }\n");
        s.push_str("    !skip { print }\n");
        s.push_str("  ' \"$FILE\" > \"$FILE.tmp\" && sudo mv \"$FILE.tmp\" \"$FILE\"\n");
        s.push_str("fi\n");
        // 如果文件只剩 shebang 或为空，清理掉
        s.push_str("content=$(sed '/^#!\\/bin\\/sh$/d' \"$FILE\" | tr -d '[:space:]')\n");
        s.push_str("if [ -z \"$content\" ]; then sudo rm -f \"$FILE\"; fi");
        s
    }

    /// 获取 WSL2 中 Windows 主机的 IP 地址
    async fn get_wsl_host_ip(distro_name: &str) -> Result<String> {
        // WSL2 中，默认网关就是 Windows 主机 IP
        let output = HiddenProcess::exec_string(
            "wsl.exe",
            &[
                "-d",
                distro_name,
                "-e",
                "bash",
                "-c",
                "ip route show default | awk '{print $3}'",
            ],
        )
        .await
        .unwrap_or_default();

        let ip = output.trim().to_string();
        if ip.is_empty() {
            // 回退到常见的 WSL 网关地址
            Ok("172.24.160.1".to_string())
        } else {
            Ok(ip)
        }
    }
}
