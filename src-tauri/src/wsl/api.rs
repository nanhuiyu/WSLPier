use anyhow::Result;
use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use tracing::debug;
use windows::core::{PCWSTR, PSTR};
use windows::Win32::Foundation::HMODULE;
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};

// wslapi.dll FFI 绑定（运行时动态加载）
// 提供比 CLI 更快的 WSL 查询能力。
// 使用 LoadLibrary/GetProcAddress 动态加载，避免链接 wslapi.lib。

/// 函数指针类型
type FnIsDistributionRegistered = unsafe extern "system" fn(PCWSTR) -> i32;
type FnGetDistributionConfiguration = unsafe extern "system" fn(
    PCWSTR,
    *mut u32,
    *mut u64,
    *mut u32,
    *mut *mut PCWSTR,
    *mut u32,
) -> i32;

/// WSL 发行版配置信息（通过 wslapi.dll 获取）
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct WslDistributionConfig {
    /// WSL 版本（1 或 2）
    pub version: u32,
    /// 默认 UID
    pub default_uid: u64,
    /// WSL 标志位
    pub flags: u32,
    /// 环境变量数量
    pub env_count: u32,
}

/// WSL API 封装（运行时动态加载 wslapi.dll）
pub struct WslApi;

/// 尝试加载 wslapi.dll 并获取函数指针
fn load_wslapi() -> Option<(HMODULE, FnIsDistributionRegistered, FnGetDistributionConfiguration)> {
    let dll_name: Vec<u16> = OsStr::new("wslapi.dll")
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    let module = unsafe { LoadLibraryW(PCWSTR(dll_name.as_ptr())) }.ok()?;

    let fn_is_reg = unsafe {
        GetProcAddress(module, PSTR(b"WslIsDistributionRegistered\0".as_ptr() as *mut u8))
    };
    let fn_get_config = unsafe {
        GetProcAddress(module, PSTR(b"WslGetDistributionConfiguration\0".as_ptr() as *mut u8))
    };

    let is_reg = fn_is_reg?;
    let get_config = fn_get_config?;

    let is_reg_fn: FnIsDistributionRegistered = unsafe { std::mem::transmute(is_reg) };
    let get_config_fn: FnGetDistributionConfiguration = unsafe { std::mem::transmute(get_config) };

    Some((module, is_reg_fn, get_config_fn))
}

impl WslApi {
    /// 快速检查发行版是否已注册
    ///
    /// 比 `wsl -l -v` 快约 10 倍，因为直接调用 DLL 而不启动子进程。
    /// 如果 wslapi.dll 不可用（WSL 未安装），返回 false。
    pub fn is_registered(name: &str) -> bool {
        let loaded = match load_wslapi() {
            Some(v) => v,
            None => return false,
        };
        let (_, is_reg_fn, _) = loaded;
        let wide = to_wide(name);
        let result = unsafe { is_reg_fn(PCWSTR(wide.as_ptr())) };
        result != 0
    }

    /// 获取发行版配置信息
    ///
    /// 通过 wslapi.dll 直接获取发行版的版本号、默认用户等信息。
    /// 不会触发发行版启动。
    pub fn get_configuration(name: &str) -> Result<WslDistributionConfig> {
        let loaded = load_wslapi()
            .ok_or_else(|| anyhow::anyhow!("wslapi.dll 不可用，WSL 可能未安装"))?;
        let (_, _, get_config_fn) = loaded;

        let wide = to_wide(name);
        let mut version: u32 = 0;
        let mut default_uid: u64 = 0;
        let mut flags: u32 = 0;
        let mut env_ptr: *mut PCWSTR = std::ptr::null_mut();
        let mut env_count: u32 = 0;

        let hr = unsafe {
            get_config_fn(
                PCWSTR(wide.as_ptr()),
                &mut version,
                &mut default_uid,
                &mut flags,
                &mut env_ptr,
                &mut env_count,
            )
        };

        if hr < 0 {
            anyhow::bail!(
                "WslGetDistributionConfiguration 失败 (HRESULT: 0x{:08x})",
                hr as u32
            );
        }

        // 释放环境变量内存
        if !env_ptr.is_null() && env_count > 0 {
            unsafe {
                windows::Win32::System::Com::CoTaskMemFree(Some(env_ptr as *const _));
            }
        }

        debug!(
            name,
            version, default_uid, flags, env_count,
            "获取到发行版配置"
        );

        Ok(WslDistributionConfig {
            version,
            default_uid,
            flags,
            env_count,
        })
    }

    /// 批量检查多个发行版的注册状态
    ///
    /// 对每个名称调用 is_registered，返回 (名称, 是否注册) 的列表。
    /// 比逐个调用 CLI 命令高效得多。
    pub fn batch_check_registered(names: &[String]) -> Vec<(String, bool)> {
        names
            .iter()
            .map(|name| {
                let registered = Self::is_registered(name);
                (name.clone(), registered)
            })
            .collect()
    }
}

/// 将 Rust 字符串转换为 Windows 宽字符串（UTF-16 + null 终止符）
fn to_wide(s: &str) -> Vec<u16> {
    OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_registered_nonexistent() {
        // 一个几乎不可能存在的发行版名称
        let result = WslApi::is_registered("__wsl_commander_test_nonexistent__");
        assert!(!result);
    }

    #[test]
    fn test_to_wide() {
        let wide = to_wide("Ubuntu");
        assert_eq!(wide.len(), 7); // 6 chars + null
        assert_eq!(wide[0], 'U' as u16);
        assert_eq!(wide[6], 0);
    }
}
