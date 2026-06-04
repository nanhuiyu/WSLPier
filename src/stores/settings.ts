import { create } from "zustand";
import { isAutostartEnabled, enableAutostart, disableAutostart, getWslConfig, setVmIdleTimeout } from "@/lib/tauri";
import i18n from "@/i18n";

// ============================================
// 应用设置状态管理（带 localStorage 持久化）
// ============================================

export type ThemeMode = "dark" | "light" | "system";

interface SettingsState {
  theme: ThemeMode;
  language: string;
  pollInterval: number; // 毫秒
  autoRefresh: boolean;
  minimizeToTray: boolean;
  autoStartWsl: boolean;
  autoStartApp: boolean; // 开机自启动
  // WSL 全局配置
  vmIdleTimeout: number | null; // null = 默认 (60s), 0 = 禁用
  vmIdleTimeoutLoading: boolean;

  // --- Actions ---
  setTheme: (theme: ThemeMode) => void;
  setLanguage: (lang: string) => void;
  setPollInterval: (interval: number) => void;
  setAutoRefresh: (value: boolean) => void;
  setMinimizeToTray: (value: boolean) => void;
  setAutoStartWsl: (value: boolean) => void;
  setAutoStartApp: (value: boolean) => void;
  initAutoStart: () => Promise<void>;
  loadWslConfig: () => Promise<void>;
  setVmIdleTimeoutOption: (timeoutMs: number | null) => Promise<void>;
}

// 从 localStorage 恢复
function loadSettings(): Partial<SettingsState> {
  try {
    const saved = localStorage.getItem("wsl-pier-settings");
    if (saved) return JSON.parse(saved);
  } catch {}
  return {};
}

// 保存到 localStorage
function saveSettings(state: Partial<SettingsState>) {
  try {
    localStorage.setItem("wsl-pier-settings", JSON.stringify(state));
  } catch {}
}

const saved = loadSettings();

export const useSettingsStore = create<SettingsState>((set, get) => ({
  theme: (saved.theme as ThemeMode) || "light",
  language: saved.language || "zh-CN",
  pollInterval: saved.pollInterval || 60000,
  autoRefresh: saved.autoRefresh ?? true,
  minimizeToTray: saved.minimizeToTray ?? true,
  autoStartWsl: saved.autoStartWsl ?? false,
  autoStartApp: false, // 默认关闭，从系统实际状态初始化
  vmIdleTimeout: null,
  vmIdleTimeoutLoading: false,

  setTheme: (theme) => {
    // 同步到 DOM
    const root = document.documentElement;
    if (theme === "dark") {
      root.setAttribute("data-theme", "dark");
    } else if (theme === "light") {
      root.setAttribute("data-theme", "light");
    } else {
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      root.setAttribute("data-theme", prefersDark ? "dark" : "light");
    }
    set({ theme });
    saveSettings({ ...get(), theme });
  },

  setLanguage: (lang) => {
    i18n.changeLanguage(lang);
    set({ language: lang });
    saveSettings({ ...get(), language: lang });
  },

  setPollInterval: (interval) => {
    set({ pollInterval: interval });
    saveSettings({ ...get(), pollInterval: interval });
  },

  setAutoRefresh: (value) => {
    set({ autoRefresh: value });
    saveSettings({ ...get(), autoRefresh: value });
  },

  setMinimizeToTray: (value) => {
    set({ minimizeToTray: value });
    saveSettings({ ...get(), minimizeToTray: value });
  },

  setAutoStartWsl: (value) => {
    set({ autoStartWsl: value });
    saveSettings({ ...get(), autoStartWsl: value });
  },

  setAutoStartApp: async (value) => {
    try {
      if (value) {
        await enableAutostart();
      } else {
        await disableAutostart();
      }
      set({ autoStartApp: value });
      saveSettings({ ...get(), autoStartApp: value });
    } catch (err) {
      console.error("设置自启动失败:", err);
    }
  },

  initAutoStart: async () => {
    try {
      const enabled = await isAutostartEnabled();
      set({ autoStartApp: enabled });
    } catch {
      // 自启动检查失败不阻塞
    }
  },

  loadWslConfig: async () => {
    try {
      const config = await getWslConfig();
      set({ vmIdleTimeout: config.vm_idle_timeout });
    } catch {
      // 读取失败不阻塞
    }
  },

  setVmIdleTimeoutOption: async (timeoutMs: number | null) => {
    set({ vmIdleTimeoutLoading: true });
    try {
      await setVmIdleTimeout(timeoutMs);
      set({ vmIdleTimeout: timeoutMs, vmIdleTimeoutLoading: false });
    } catch (err) {
      console.error("设置 vmIdleTimeout 失败:", err);
      set({ vmIdleTimeoutLoading: false });
    }
  },
}));
