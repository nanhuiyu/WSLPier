import { create } from "zustand";
import type { WslDistro, DistroStatus } from "@/lib/tauri";

// ============================================
// 发行版状态管理
// ============================================

interface DistroState {
  /** 所有发行版列表 */
  distros: WslDistro[];
  /** 当前安装中的发行版名称 */
  installingName: string | null;
  /** 是否正在加载 */
  loading: boolean;
  /** 刷新动画是否进行中 */
  manualRefreshing: boolean;
  /** 错误信息 */
  error: string | null;
  /** 上次刷新时间 */
  lastRefresh: number;
  /** 刷新触发器：设置关闭、页面切换时递增，Dashboard 监听并刷新 */
  refreshTrigger: number;
  /** 各发行版的 systemd 状态（由 Settings 页更新） */
  systemdStatus: Record<string, boolean>;

  // --- Actions ---
  setDistros: (distros: WslDistro[]) => void;
  setInstallingName: (name: string | null) => void;
  setLoading: (loading: boolean) => void;
  setManualRefreshing: (value: boolean) => void;
  setError: (error: string | null) => void;
  updateDistroStatus: (name: string, status: DistroStatus) => void;
  getDistro: (name: string) => WslDistro | undefined;
  triggerRefresh: () => void;
  setSystemdStatus: (name: string, enabled: boolean) => void;
}

export const useDistroStore = create<DistroState>((set, get) => ({
  distros: [],
  installingName: null,
  loading: false,
  manualRefreshing: false,
  error: null,
  lastRefresh: 0,
  refreshTrigger: 0,
  systemdStatus: {},

  setDistros: (distros) =>
    set({ distros, lastRefresh: Date.now(), error: null }),

  setInstallingName: (installingName) => set({ installingName }),

  setLoading: (loading) => set({ loading }),

  setManualRefreshing: (manualRefreshing) => set({ manualRefreshing }),

  setError: (error) => set({ error }),

  updateDistroStatus: (name, status) =>
    set((state) => ({
      distros: state.distros.map((d) =>
        d.name === name ? { ...d, status } : d
      ),
    })),

  getDistro: (name) => get().distros.find((d) => d.name === name),

  triggerRefresh: () => set((state) => ({ refreshTrigger: state.refreshTrigger + 1 })),

  setSystemdStatus: (name, enabled) =>
    set((state) => ({
      systemdStatus: { ...state.systemdStatus, [name]: enabled },
    })),
}));
