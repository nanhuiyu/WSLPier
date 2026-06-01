use crate::process::HiddenProcess;
use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use tracing::info;

/// 监听端口信息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortInfo {
    /// 协议 (tcp / tcp6)
    pub protocol: String,
    /// 本地监听地址
    pub local_address: String,
    /// 本地端口
    pub port: u16,
    /// 进程 PID
    pub pid: Option<u32>,
    /// 进程名称（如果能获取）
    pub process_name: String,
}

/// Windows 端口转发规则
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortProxyRule {
    /// 监听地址
    pub listen_address: String,
    /// 监听端口
    pub listen_port: u16,
    /// 连接地址（转发目标）
    pub connect_address: String,
    /// 连接端口（转发目标）
    pub connect_port: u16,
    /// 协议
    pub protocol: String,
}

/// 端口管理器
pub struct PortManager;

impl PortManager {
    /// 获取指定 WSL 发行版的监听端口列表
    ///
    /// 通过在 WSL 内执行 `ss -tlnp` 获取 TCP 监听端口。
    pub async fn get_distro_ports(distro_name: &str) -> Result<Vec<PortInfo>> {
        info!(distro = %distro_name, "获取发行版监听端口");

        let output = HiddenProcess::exec_string(
            "wsl.exe",
            &["-d", distro_name, "-e", "ss", "-tlnp"],
        )
        .await
        .unwrap_or_default();

        let ports = Self::parse_ss_output(&output);
        info!(distro = %distro_name, count = ports.len(), "获取到监听端口");
        Ok(ports)
    }

    /// 解析 `ss -tlnp` 的输出
    fn parse_ss_output(output: &str) -> Vec<PortInfo> {
        let mut ports = Vec::new();

        for line in output.lines().skip(1) {
            // 跳过标题行
            let parts: Vec<&str> = line.split_whitespace().collect();
            if parts.len() < 5 {
                continue;
            }

            let protocol = parts[0].to_string();
            let local_addr = parts[3].to_string();

            // 解析地址:端口（可能是 *:80 或 0.0.0.0:80 或 [::]:80）
            let (addr, port) = Self::parse_address(&local_addr);
            let port = match port {
                Some(p) => p,
                None => continue,
            };

            // 尝试提取进程信息（第 5 列可能是 users:(("name",pid=1234,fd=5))）
            let process_name = if parts.len() > 5 {
                Self::extract_process_name(parts[5])
            } else {
                String::new()
            };

            ports.push(PortInfo {
                protocol,
                local_address: addr,
                port,
                pid: None,
                process_name,
            });
        }

        ports
    }

    /// 解析地址:端口格式
    fn parse_address(addr: &str) -> (String, Option<u16>) {
        // 处理各种格式:
        // *:80
        // 0.0.0.0:80
        // [::]:80
        // 127.0.0.1:3000

        if let Some(idx) = addr.rfind(':') {
            let addr_part = &addr[..idx];
            let port_str = &addr[idx + 1..];
            let clean_addr = addr_part.trim_start_matches('[').trim_end_matches(']');
            match port_str.parse::<u16>() {
                Ok(port) => (clean_addr.to_string(), Some(port)),
                Err(_) => (addr.to_string(), None),
            }
        } else {
            (addr.to_string(), None)
        }
    }

    /// 从 ss 输出中提取进程名
    fn extract_process_name(s: &str) -> String {
        // 格式: users:(("nginx",pid=1234,fd=5))
        //              ^开引号             ^闭引号
        if let Some(start) = s.find("((") {
            let after_parens = &s[start + 2..];
            // 跳过开引号，找闭引号
            if after_parens.starts_with('"') {
                if let Some(end) = after_parens[1..].find('"') {
                    return after_parens[1..1 + end].to_string();
                }
            }
        }
        String::new()
    }

    /// 获取 Windows 端口转发规则（netsh interface portproxy）
    pub async fn get_portproxy_rules() -> Result<Vec<PortProxyRule>> {
        info!("获取端口转发规则");

        let output = HiddenProcess::exec_string_lossy(
            "netsh",
            &["interface", "portproxy", "show", "all"],
        )
        .await
        .context("执行 netsh portproxy show all 失败")?;

        let rules = Self::parse_portproxy_output(&output);
        info!(count = rules.len(), "获取到端口转发规则");
        Ok(rules)
    }

    /// 解析 netsh portproxy show all 的输出
    ///
    /// `netsh interface portproxy show all` 典型输出格式（4列，无协议列）：
    /// ```text
    /// 侦听 ipv4:                     连接到 ipv4:
    ///
    /// 地址            端口        地址            端口
    /// --------------- ----------  --------------- ----------
    /// 0.0.0.0         8080        127.0.0.1       80
    /// ```
    fn parse_portproxy_output(output: &str) -> Vec<PortProxyRule> {
        let mut rules = Vec::new();

        for line in output.lines() {
            let line = line.trim();
            // 跳过标题、空行和分隔线
            if line.is_empty() || line.contains("---") {
                continue;
            }
            // 跳过标题行（中英文均覆盖，同时用关键词兜底）
            if line.contains("ipv4")
                || line.contains("ipv6")
                || line.starts_with("侦听")
                || line.starts_with("连接")
                || line.starts_with("Listen")
                || line.starts_with("Connect")
                || line.starts_with("地址")
                || line.starts_with("Address")
            {
                continue;
            }

            // netsh portproxy show all 输出 4 列：
            //   listen_address  listen_port  connect_address  connect_port
            // 部分 Windows 版本/区域可能带第 5 列（协议）
            let parts: Vec<&str> = line.split_whitespace().collect();
            if parts.len() >= 4 {
                if let (Ok(lp), Ok(cp)) = (parts[1].parse::<u16>(), parts[3].parse::<u16>()) {
                    rules.push(PortProxyRule {
                        listen_address: parts[0].to_string(),
                        listen_port: lp,
                        connect_address: parts[2].to_string(),
                        connect_port: cp,
                        protocol: if parts.len() > 4 {
                            parts[4].to_string()
                        } else {
                            "tcp".to_string()
                        },
                    });
                }
            }
        }

        rules
    }

    /// 检查当前进程是否具备管理员权限
    pub async fn is_elevated() -> bool {
        let output = HiddenProcess::exec("net", &["session"]).await;
        match output {
            Ok(output) => output.status.success(),
            Err(_) => false,
        }
    }

    /// 添加端口转发规则
    ///
    /// 注意：需要管理员权限
    pub async fn add_portproxy(
        listen_port: u16,
        connect_address: &str,
        connect_port: u16,
    ) -> Result<()> {
        info!(
            listen_port,
            connect_address, connect_port, "添加端口转发规则"
        );

        let output = HiddenProcess::exec(
            "netsh",
            &[
                "interface",
                "portproxy",
                "add",
                "v4tov4",
                &format!("listenport={}", listen_port),
                "listenaddress=0.0.0.0",
                &format!("connectport={}", connect_port),
                &format!("connectaddress={}", connect_address),
            ],
        )
        .await?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("添加端口转发规则失败: {}", stderr.trim());
        }

        info!("端口转发规则添加成功");
        Ok(())
    }

    /// 删除端口转发规则
    ///
    /// 注意：需要管理员权限
    pub async fn delete_portproxy(listen_port: u16) -> Result<()> {
        info!(listen_port, "删除端口转发规则");

        let output = HiddenProcess::exec(
            "netsh",
            &[
                "interface",
                "portproxy",
                "delete",
                "v4tov4",
                &format!("listenport={}", listen_port),
                "listenaddress=0.0.0.0",
            ],
        )
        .await?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("删除端口转发规则失败: {}", stderr.trim());
        }

        info!("端口转发规则删除成功");
        Ok(())
    }

    /// 检查端口是否被占用（在 Windows 侧）
    pub async fn check_port_in_use(port: u16) -> bool {
        let output = HiddenProcess::exec_string_lossy(
            "netstat",
            &["-ano", "-p", "tcp"],
        )
        .await
        .unwrap_or_default();

        for line in output.lines() {
            if line.contains(&format!(":{}", port)) && line.contains("LISTENING") {
                return true;
            }
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_address() {
        assert_eq!(
            PortManager::parse_address("*:80"),
            ("*".to_string(), Some(80))
        );
        assert_eq!(
            PortManager::parse_address("0.0.0.0:3000"),
            ("0.0.0.0".to_string(), Some(3000))
        );
        assert_eq!(
            PortManager::parse_address("[::]:8080"),
            ("::".to_string(), Some(8080))
        );
    }

    #[test]
    fn test_parse_portproxy_output_chinese() {
        let output = "侦听 ipv4:                     连接到 ipv4:\n\n地址            端口        地址            端口\n--------------- ----------  --------------- ----------\n0.0.0.0         8080        127.0.0.1       80\n\n侦听 ipv6:                     连接到 ipv6:\n\n地址            端口        地址            端口\n--------------- ----------  --------------- ----------";
        let rules = PortManager::parse_portproxy_output(output);
        assert_eq!(rules.len(), 1);
        assert_eq!(rules[0].listen_address, "0.0.0.0");
        assert_eq!(rules[0].listen_port, 8080);
        assert_eq!(rules[0].connect_address, "127.0.0.1");
        assert_eq!(rules[0].connect_port, 80);
        assert_eq!(rules[0].protocol, "tcp");
    }

    #[test]
    fn test_parse_portproxy_output_english() {
        let output = "Listen on ipv4:             Connect to ipv4:\n\nAddress         Port        Address         Port\n--------------- ----------  --------------- ----------\n0.0.0.0         3000        192.168.1.100   3000\n0.0.0.0         8080        127.0.0.1       80\n\nListen on ipv6:             Connect to ipv6:\n\nAddress         Port        Address         Port\n--------------- ----------  --------------- ----------";
        let rules = PortManager::parse_portproxy_output(output);
        assert_eq!(rules.len(), 2);
        assert_eq!(rules[0].listen_port, 3000);
        assert_eq!(rules[0].connect_address, "192.168.1.100");
        assert_eq!(rules[1].listen_port, 8080);
        assert_eq!(rules[1].connect_address, "127.0.0.1");
    }

    #[test]
    fn test_parse_portproxy_output_empty() {
        let output = "侦听 ipv4:                     连接到 ipv4:\n\n地址            端口        地址            端口\n--------------- ----------  --------------- ----------\n\n侦听 ipv6:                     连接到 ipv6:\n\n地址            端口        地址            端口\n--------------- ----------  --------------- ----------";
        let rules = PortManager::parse_portproxy_output(output);
        assert_eq!(rules.len(), 0);
    }

    #[test]
    fn test_parse_ss_output() {
        let output = "State  Recv-Q Send-Q  Local Address:Port  Peer Address:Port Process\nLISTEN 0      4096          0.0.0.0:22         0.0.0.0:* users:((\"sshd\",pid=1234,fd=3))\nLISTEN 0      511           0.0.0.0:80         0.0.0.0:* users:((\"nginx\",pid=5678,fd=6))";
        let ports = PortManager::parse_ss_output(output);
        assert_eq!(ports.len(), 2);
        assert_eq!(ports[0].port, 22);
        assert_eq!(ports[0].process_name, "sshd");
        assert_eq!(ports[1].port, 80);
        assert_eq!(ports[1].process_name, "nginx");
    }
}
