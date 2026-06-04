use anyhow::{Context, Result};
use std::process::{Output, Stdio};
use tokio::io::AsyncWriteExt;
use std::time::Duration;
use tokio::process::Command;
use tokio_util::sync::CancellationToken;
use tracing::{debug, trace};

/// 无窗口进程管理器
///
/// 所有 wsl.exe 调用通过此模块创建，确保不会弹出控制台窗口。
/// 在 Windows 上使用 CREATE_NO_WINDOW 标志。
pub struct HiddenProcess;

impl HiddenProcess {
    /// 执行命令并等待完成，捕获 stdout + stderr
    ///
    /// # Windows 行为
    /// 使用 `CREATE_NO_WINDOW` 标志创建进程，完全不弹出控制台窗口。
    /// 这比 "创建后隐藏" 的方案更干净，因为后者会短暂闪烁。
    pub async fn exec(program: &str, args: &[&str]) -> Result<Output> {
        debug!(program, ?args, "执行无窗口进程");

        let mut cmd = Command::new(program);
        cmd.args(args);

        // Windows 特定：抑制控制台窗口
        #[cfg(target_os = "windows")]
        {
            // CREATE_NO_WINDOW = 0x08000000
            // 不创建控制台窗口，不闪烁，不抢焦点
            cmd.creation_flags(0x0800_0000);
        }

        let output = cmd
            .output()
            .await
            .with_context(|| format!("执行命令失败: {} {:?}", program, args))?;

        trace!(
            status = output.status.code(),
            stdout_len = output.stdout.len(),
            stderr_len = output.stderr.len(),
            "进程执行完成"
        );

        Ok(output)
    }

    /// 执行命令并向 stdin 写入内容，捕获 stdout + stderr。
    pub async fn exec_with_stdin(program: &str, args: &[&str], stdin: &[u8]) -> Result<Output> {
        debug!(program, ?args, stdin_len = stdin.len(), "执行无窗口进程（带 stdin）");

        let mut cmd = Command::new(program);
        cmd.args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(target_os = "windows")]
        {
            cmd.creation_flags(0x0800_0000);
        }

        let mut child = cmd
            .spawn()
            .with_context(|| format!("启动命令失败: {} {:?}", program, args))?;

        if let Some(mut child_stdin) = child.stdin.take() {
            child_stdin
                .write_all(stdin)
                .await
                .context("写入 stdin 失败")?;
        }

        let output = child
            .wait_with_output()
            .await
            .with_context(|| format!("等待命令完成失败: {} {:?}", program, args))?;

        trace!(
            status = output.status.code(),
            stdout_len = output.stdout.len(),
            stderr_len = output.stderr.len(),
            "进程执行完成（带 stdin）"
        );

        Ok(output)
    }

    /// 执行命令并等待完成，带超时保护。
    ///
    /// 超时后返回错误，避免 UI 永久停留在同一阶段。
    pub async fn exec_timeout(program: &str, args: &[&str], timeout: Duration) -> Result<Output> {
        debug!(program, ?args, ?timeout, "执行无窗口进程（带超时）");

        let mut cmd = Command::new(program);
        cmd.args(args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(target_os = "windows")]
        {
            cmd.creation_flags(0x0800_0000);
        }

        let output = tokio::time::timeout(timeout, cmd.output())
            .await
            .map_err(|_| anyhow::anyhow!(
                "命令超时（{} 秒）: {} {:?}",
                timeout.as_secs(),
                program,
                args
            ))?
            .with_context(|| format!("执行命令失败: {} {:?}", program, args))?;

        trace!(
            status = output.status.code(),
            stdout_len = output.stdout.len(),
            stderr_len = output.stderr.len(),
            "进程执行完成（带超时）"
        );

        Ok(output)
    }

    /// 执行命令并等待完成，带取消支持。
    ///
    /// 调用方触发 CancellationToken 后会终止子进程，避免 export/import 这类长耗时操作
    /// 在用户取消后继续后台运行。
    pub async fn exec_cancellable(
        program: &str,
        args: &[&str],
        cancel_token: CancellationToken,
    ) -> Result<Output> {
        debug!(program, ?args, "执行无窗口进程（可取消）");

        let mut cmd = Command::new(program);
        cmd.args(args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(target_os = "windows")]
        {
            cmd.creation_flags(0x0800_0000);
        }

        let child = cmd
            .kill_on_drop(true)
            .spawn()
            .with_context(|| format!("启动命令失败: {} {:?}", program, args))?;

        tokio::select! {
            output = child.wait_with_output() => {
                let output = output.with_context(|| format!("等待命令完成失败: {} {:?}", program, args))?;
                trace!(
                    status = output.status.code(),
                    stdout_len = output.stdout.len(),
                    stderr_len = output.stderr.len(),
                    "进程执行完成（可取消）"
                );
                Ok(output)
            }
            _ = cancel_token.cancelled() => {
                anyhow::bail!("操作已取消")
            }
        }
    }

    /// 执行命令并返回 stdout 字符串（UTF-8）
    ///
    /// 适用于输出确定为 UTF-8 的命令（如 wsl.exe 内部命令）。
    /// 对于 Windows 系统命令（netsh、net、sc 等），请使用 `exec_string_lossy`。
    pub async fn exec_string(program: &str, args: &[&str]) -> Result<String> {
        let output = Self::exec(program, args).await?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!(
                "命令执行失败 (exit {}): {}",
                output.status.code().unwrap_or(-1),
                stderr.trim()
            );
        }

        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    }

    /// 执行命令并返回 stdout 字符串（自动检测编码）
    ///
    /// Windows 系统命令（netsh、net、sc 等）的输出使用系统 ANSI 代码页
    /// （中文 Windows 上为 GBK/CP936），而非 UTF-8。
    ///
    /// 此方法按以下优先级解码：
    /// 1. 检测 UTF-8 BOM → 直接按 UTF-8 解码
    /// 2. 尝试 UTF-8 解码，若无错误则接受
    /// 3. 回退到系统 ANSI 代码页（GBK）解码
    pub async fn exec_string_lossy(program: &str, args: &[&str]) -> Result<String> {
        let output = Self::exec(program, args).await?;

        if !output.status.success() {
            let stderr = Self::decode_bytes_lossy(&output.stderr);
            anyhow::bail!(
                "命令执行失败 (exit {}): {}",
                output.status.code().unwrap_or(-1),
                stderr.trim()
            );
        }

        Ok(Self::decode_bytes_lossy(&output.stdout))
    }

    /// 智能解码字节数组：优先 UTF-8，回退到系统 ANSI 代码页
    fn decode_bytes_lossy(bytes: &[u8]) -> String {
        // 1. UTF-8 BOM 检测
        if bytes.len() >= 3 && bytes[..3] == [0xEF, 0xBB, 0xBF] {
            return String::from_utf8_lossy(&bytes[3..]).to_string();
        }

        // 2. 尝试严格 UTF-8 解码
        if let Ok(s) = std::str::from_utf8(bytes) {
            return s.to_string();
        }

        // 3. 回退：按系统 ANSI 代码页解码（中文 Windows 为 GBK）
        #[cfg(target_os = "windows")]
        {
            let (decoded, _encoding, had_errors) = encoding_rs::GBK.decode(bytes);
            if had_errors {
                debug!(bytes_len = bytes.len(), "GBK 解码存在错误字节，部分字符可能丢失");
            }
            return decoded.into_owned();
        }

        #[cfg(not(target_os = "windows"))]
        {
            // 非 Windows 平台直接 UTF-8 lossy
            String::from_utf8_lossy(bytes).to_string()
        }
    }

    /// 执行命令并返回 stdout（原始字节，用于处理 UTF-16LE 等特殊编码）
    pub async fn exec_raw(program: &str, args: &[&str]) -> Result<(Vec<u8>, Vec<u8>, i32)> {
        let output = Self::exec(program, args).await?;
        let exit_code = output.status.code().unwrap_or(-1);
        Ok((output.stdout, output.stderr, exit_code))
    }

    /// 执行命令（不关心输出，只关心是否成功）
    pub async fn exec_ok(program: &str, args: &[&str]) -> Result<bool> {
        let output = Self::exec(program, args).await?;
        Ok(output.status.success())
    }
}
