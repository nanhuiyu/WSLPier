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
  /** 错误信息 */
  error: string | null;
  /** 上次刷新时间 */
  lastRefresh: number;

  // --- Actions ---
  setDistros: (distros: WslDistro[]) => void;
  setInstallingName: (name: string | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  updateDistroStatus: (name: string, status: DistroStatus) => void;
  getDistro: (name: string) => WslDistro | undefined;
}

export const useDistroStore = create<DistroState>((set, get) => ({
  distros: [],
  installingName: null,
  loading: false,
  error: null,
  lastRefresh: 0,

  setDistros: (distros) =>
    set({ distros, lastRefresh: Date.now(), error: null }),

  setInstallingName: (installingName) => set({ installingName }),

  setLoading: (loading) => set({ loading }),

  setError: (error) => set({ error }),

  updateDistroStatus: (name, status) =>
    set((state) => ({
      distros: state.distros.map((d) =>
        d.name === name ? { ...d, status } : d
      ),
    })),

  getDistro: (name) => get().distros.find((d) => d.name === name),
}));
