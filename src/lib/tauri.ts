import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { enable, isEnabled, disable } from "@tauri-apps/plugin-autostart";

// ============================================
// WSL 发行版类型定义
// ============================================

/** WSL 发行版状态 */
export type DistroStatus = "running" | "stopped" | "installing" | "exporting" | "error";

/** WSL 版本 */
export type WslVersion = 1 | 2;

/** 发行版信息 */
export interface WslDistro {
  name: string;
  status: DistroStatus;
  wsl_version: WslVersion;
  is_default: boolean;
  kernel_version: string;
  default_user: string;
  vhdx_path: string;
  vhdx_size_bytes: number;
  vhdx_actual_bytes: number;
  distro_type: string; // Ubuntu, Debian, Arch, DockerDesktop, etc.
  is_docker_managed: boolean;
}

/** 状态变化事件 */
export interface StatusChangeEvent {
  distro_name: string;
  old_status: DistroStatus;
  new_status: DistroStatus;
}

// ============================================
// Tauri IPC 调用封装
// ============================================

/**
 * 获取所有 WSL 发行版列表
 */
export async function getDistros(): Promise<WslDistro[]> {
  return invoke<WslDistro[]>("get_distros");
}

/**
 * 启动指定发行版
 */
export async function startDistro(name: string): Promise<string> {
  return invoke<string>("start_distro", { name });
}

/**
 * 关闭指定发行版（优雅关闭）
 */
export async function shutdownDistro(name: string): Promise<string> {
  return invoke<string>("shutdown_distro", { name });
}

/**
 * 终止指定发行版（强制终止）
 */
export async function terminateDistro(name: string): Promise<string> {
  return invoke<string>("terminate_distro", { name });
}

/**
 * 注销指定发行版（删除，需二次确认）
 */
export async function unregisterDistro(name: string): Promise<string> {
  return invoke<string>("unregister_distro", { name });
}

/**
 * 设置默认发行版
 */
export async function setDefaultDistro(name: string): Promise<string> {
  return invoke<string>("set_default_distro", { name });
}

/**
 * 全部关闭
 */
export async function shutdownAll(): Promise<string> {
  return invoke<string>("shutdown_all");
}

// ============================================
// 在线发行版
// ============================================

export interface OnlineDistro {
  name: string;
  friendly_name: string;
}

/** 获取微软商店中可安装的发行版列表 */
export async function getOnlineDistros(): Promise<OnlineDistro[]> {
  return invoke<OnlineDistro[]>("get_online_distros");
}

/** 安装指定发行版 */
export async function installDistro(name: string): Promise<string> {
  return invoke<string>("install_distro", { name });
}

/**
 * 获取系统信息
 */
export async function getSystemInfo(): Promise<SystemInfo> {
  return invoke<SystemInfo>("get_system_info");
}

// ============================================
// 快速启动
// ============================================

/** 用 Windows Terminal 打开发行版 */
export async function openTerminal(name: string): Promise<string> {
  return invoke<string>("open_terminal", { name });
}

/** 用 VS Code Remote 打开发行版 */
export async function openVSCode(name: string): Promise<string> {
  return invoke<string>("open_vscode", { name });
}

/** 用文件资源管理器打开发行版 */
export async function openExplorer(name: string): Promise<string> {
  return invoke<string>("open_explorer", { name });
}

// ============================================
// 窗口控制（由 Rust 后端执行，避免前端 window API 权限/时序问题）
// ============================================

export async function windowMinimize(): Promise<void> {
  return invoke<void>("window_minimize");
}

export async function windowToggleMaximize(): Promise<boolean> {
  return invoke<boolean>("window_toggle_maximize");
}

export async function windowClose(minimizeToTray: boolean): Promise<void> {
  return invoke<void>("window_close", { minimizeToTray });
}

export async function windowShow(): Promise<void> {
  return invoke<void>("window_show");
}

/** 系统信息 */
export interface SystemInfo {
  wsl_version: string;
  wsl_available: boolean;
  hyperv_enabled: boolean;
  total_memory_gb: number;
  available_memory_gb: number;
}

// ============================================
// Tauri Event 监听
// ============================================

/**
 * 监听 WSL 状态变化事件
 */
export function onStatusChange(callback: (event: StatusChangeEvent) => void): UnlistenFn {
  // listen 返回 Promise<UnlistenFn>，但我们在 useEffect 中使用
  let unlisten: UnlistenFn | null = null;
  listen<StatusChangeEvent>("wsl://status-change", (event) => {
    callback(event.payload);
  }).then((fn) => {
    unlisten = fn;
  });
  return () => unlisten?.();
}

/**
 * 监听操作进度事件（迁移、导入导出等）
 */
export function onOperationProgress(
  callback: (event: OperationProgressEvent) => void
): UnlistenFn {
  let unlisten: UnlistenFn | null = null;
  listen<OperationProgressEvent>("wsl://operation-progress", (event) => {
    callback(event.payload);
  }).then((fn) => {
    unlisten = fn;
  });
  return () => unlisten?.();
}

/** 操作进度事件 */
export interface OperationProgressEvent {
  operation: string; // "migration" | "export" | "import"
  phase: string;
  progress: number; // 0.0 ~ 1.0
  speed_bytes_per_sec: number;
  eta_seconds: number;
  message: string;
}

// ============================================
// 迁移系统
// ============================================

/** 迁移阶段 */
export type MigrationPhase =
  | "preparing"
  | "pre_checking"
  | "shutting_down"
  | "exporting"
  | "unregistering"
  | "importing"
  | "cleaning"
  | "done"
  | "failed"
  | "cancelled";

/** 迁移状态（来自后端实时推送） */
export interface MigrationState {
  phase: MigrationPhase;
  percent: number;
  message: string;
  speed_bytes_per_sec: number;
  eta_seconds: number;
  bytes_copied: number;
  total_bytes: number;
  hash: string;
  error: string | null;
}

/** 发起迁移 */
export async function migrateDistro(
  distroName: string,
  targetDir: string,
  deleteSource: boolean
): Promise<string> {
  return invoke<string>("migrate_distro", {
    distroName,
    targetDir,
    deleteSource,
  });
}

/** 取消迁移 */
export async function cancelMigration(jobId: string): Promise<void> {
  return invoke<void>("cancel_migration", { jobId });
}

/** 获取可恢复的迁移任务 */
export async function getResumableMigrations(): Promise<unknown[]> {
  return invoke<unknown[]>("get_resumable_migrations");
}

/** 监听迁移进度事件 */
export function onMigrationProgress(
  callback: (state: MigrationState) => void
): UnlistenFn {
  let unlisten: UnlistenFn | null = null;
  listen<MigrationState>("wsl://migration-progress", (event) => {
    callback(event.payload);
  }).then((fn) => {
    unlisten = fn;
  });
  return () => unlisten?.();
}

// ============================================
// 导出 / 克隆
// ============================================

/** 导出发行版到 tar 文件 */
export async function exportDistro(
  name: string,
  outputPath: string
): Promise<string> {
  return invoke<string>("export_distro", {
    name,
    outputPath,
  });
}

/** 从 tar 文件导入发行版 */
export async function importDistroFromTar(
  name: string,
  installPath: string,
  tarPath: string
): Promise<string> {
  return invoke<string>("import_distro_from_tar", {
    name,
    installPath,
    tarPath,
  });
}

export interface ImportProgressEvent {
  phase: "preparing" | "importing" | "done" | "failed";
  percent: number;
  message: string;
  error: string | null;
}

/** 监听导入进度事件 */
export function onImportProgress(
  callback: (event: ImportProgressEvent) => void
): UnlistenFn {
  let unlisten: UnlistenFn | null = null;
  listen<ImportProgressEvent>("wsl://import-progress", (event) => {
    callback(event.payload);
  }).then((fn) => {
    unlisten = fn;
  });
  return () => unlisten?.();
}

/** 克隆发行版 */
export async function cloneDistro(
  sourceName: string,
  newName: string,
  targetParentDir: string
): Promise<string> {
  return invoke<string>("clone_distro", {
    sourceName,
    newName,
    targetParentDir,
  });
}

export interface ExportProgressEvent {
  phase: "preparing" | "exporting" | "done" | "failed";
  percent: number;
  message: string;
  error: string | null;
}

/** 监听导出进度事件 */
export function onExportProgress(
  callback: (event: ExportProgressEvent) => void
): UnlistenFn {
  let unlisten: UnlistenFn | null = null;
  listen<ExportProgressEvent>("wsl://export-progress", (event) => {
    callback(event.payload);
  }).then((fn) => {
    unlisten = fn;
  });
  return () => unlisten?.();
}

export interface CloneProgressEvent {
  phase: "preparing" | "checking" | "exporting" | "importing" | "cleaning" | "done" | "failed";
  percent: number;
  message: string;
  error: string | null;
}

/** 监听克隆进度事件 */
export function onCloneProgress(
  callback: (event: CloneProgressEvent) => void
): UnlistenFn {
  let unlisten: UnlistenFn | null = null;
  listen<CloneProgressEvent>("wsl://clone-progress", (event) => {
    callback(event.payload);
  }).then((fn) => {
    unlisten = fn;
  });
  return () => unlisten?.();
}

// ============================================
// 自启动管理
// ============================================

/** 检查自启动是否已启用 */
export async function isAutostartEnabled(): Promise<boolean> {
  return isEnabled();
}

/** 启用自启动 */
export async function enableAutostart(): Promise<void> {
  return enable();
}

/** 禁用自启动 */
export async function disableAutostart(): Promise<void> {
  return disable();
}

// ============================================
// 系统通知
// ============================================

/** 发送系统通知 */
export async function sendNotification(title: string, body: string): Promise<void> {
  try {
    const { isPermissionGranted, requestPermission, sendNotification: tauriSendNotification } =
      await import("@tauri-apps/plugin-notification");
    let granted = await isPermissionGranted();
    if (!granted) {
      const permission = await requestPermission();
      granted = permission === "granted";
    }
    if (granted) {
      tauriSendNotification({ title, body });
    }
  } catch {
    // 通知发送失败不阻塞操作
  }
}

// ============================================
// 健康检查
// ============================================

export interface HealthItem {
  name: string;
  status: "ok" | "warning" | "error";
  message: string;
}

export interface HealthCheckResult {
  items: HealthItem[];
  all_ok: boolean;
}

/** 执行系统健康检查 */
export async function getHealthCheck(): Promise<HealthCheckResult> {
  return invoke<HealthCheckResult>("get_health_check");
}

/** 选择文件夹（调用原生系统对话框） */
export async function pickFolder(title?: string): Promise<string | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const result = await open({
    directory: true,
    multiple: false,
    title: title || "选择文件夹",
  });
  return result ?? null;
}

/** 选择打开文件路径（调用原生系统对话框） */
export async function pickOpenFile(
  title?: string,
  filters?: { name: string; extensions: string[] }[]
): Promise<string | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const result = await open({
    directory: false,
    multiple: false,
    title: title || "选择文件",
    filters,
  });
  return typeof result === "string" ? result : null;
}

/** 选择保存文件路径（调用原生系统对话框） */
export async function pickSaveFile(
  title?: string,
  defaultPath?: string,
  filters?: { name: string; extensions: string[] }[]
): Promise<string | null> {
  const { save } = await import("@tauri-apps/plugin-dialog");
  const result = await save({
    title: title || "保存文件",
    defaultPath,
    filters,
  });
  return result ?? null;
}

// ============================================
// 网络与端口管理
// ============================================

export interface PortInfo {
  protocol: string;
  local_address: string;
  port: number;
  pid: number | null;
  process_name: string;
}

export interface PortProxyRule {
  listen_address: string;
  listen_port: number;
  connect_address: string;
  connect_port: number;
  protocol: string;
}

export interface DistroPortSummary {
  distro_name: string;
  ports: PortInfo[];
}

export interface ProxyConfig {
  http_proxy: string;
  https_proxy: string;
  all_proxy: string;
  from_system: boolean;
}

/** 获取指定发行版的监听端口 */
export async function getDistroPorts(distroName: string): Promise<PortInfo[]> {
  return invoke<PortInfo[]>("get_distro_ports", { distroName });
}

/** 获取所有运行中发行版的端口汇总 */
export async function getAllPorts(): Promise<DistroPortSummary[]> {
  return invoke<DistroPortSummary[]>("get_all_ports");
}

/** 获取端口转发规则 */
export async function getPortproxyRules(): Promise<PortProxyRule[]> {
  return invoke<PortProxyRule[]>("get_portproxy_rules");
}

/** 添加端口转发规则 */
export async function addPortproxy(
  listenPort: number,
  connectAddress: string,
  connectPort: number
): Promise<string> {
  return invoke<string>("add_portproxy", { listenPort, connectAddress, connectPort });
}

/** 删除端口转发规则 */
export async function deletePortproxy(listenPort: number): Promise<string> {
  return invoke<string>("delete_portproxy", { listenPort });
}

/** 检查当前进程是否具备管理员权限 */
export async function isElevated(): Promise<boolean> {
  return invoke<boolean>("is_elevated");
}

/** 检查 Windows 端口是否被占用 */
export async function checkPortInUse(port: number): Promise<boolean> {
  return invoke<boolean>("check_port_in_use", { port });
}

// ============================================
// WSL 全局配置（.wslconfig）
// ============================================

/** WSL 全局配置 */
export interface WslConfig {
  /** VM 闲置超时（毫秒），null 表示使用 WSL 默认值 */
  vm_idle_timeout: number | null;
}

/** 读取 .wslconfig 中的 WSL 全局配置 */
export async function getWslConfig(): Promise<WslConfig> {
  return invoke<WslConfig>("get_wsl_config");
}

/**
 * 设置 .wslconfig 中的 vmIdleTimeout
 * - 传 null 表示删除该配置项（恢复 WSL 默认的 60 秒超时）
 * - 传 0 表示禁用闲置自动关闭
 */
export async function setVmIdleTimeout(timeoutMs: number | null): Promise<void> {
  return invoke<void>("set_vm_idle_timeout", { timeoutMs });
}

// ============================================
// 发行版 systemd 管理
// ============================================

/** 发行版 /etc/wsl.conf 配置 */
export interface DistroWslConf {
  systemd: boolean;
}

/** 获取指定发行版的 systemd 状态 */
export async function getDistroSystemd(distroName: string): Promise<DistroWslConf> {
  return invoke<DistroWslConf>("get_distro_systemd", { distroName });
}

/**
 * 设置指定发行版的 systemd 启用状态
 * 启用 systemd 后，发行版内的常驻服务会保持实例运行，
 * 关闭终端后不会被 15 秒自动回收。
 */
export async function setDistroSystemd(distroName: string, enabled: boolean): Promise<void> {
  return invoke<void>("set_distro_systemd", { distroName, enabled });
}

/** 获取 Windows 系统代理设置 */
export async function getSystemProxy(): Promise<ProxyConfig> {
  return invoke<ProxyConfig>("get_system_proxy");
}

/** 同步代理到 WSL 发行版 */
export async function syncProxyToDistro(
  distroName: string,
  proxyConfig: ProxyConfig
): Promise<string> {
  return invoke<string>("sync_proxy_to_distro", { distroName, proxyConfig });
}
