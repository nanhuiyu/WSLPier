import { useEffect, useCallback, useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useDistroStore } from "@/stores/distro";
import { useSettingsStore } from "@/stores/settings";
import {
  getDistros,
  getDistroSystemd,
  startDistro,
  startDistroKeepalive,
  shutdownDistro,
  terminateDistro,
  setDefaultDistro,
  shutdownAll,
  onStatusChange,
  openTerminal,
  openVSCode,
  openExplorer,
  getOnlineDistros,
  installDistro,
  type OnlineDistro,
  type WslDistro,
} from "@/lib/tauri";
import { DistroCard } from "@/components/DistroCard";
import { EmptyState } from "@/components/EmptyState";
import { MigrationDialog } from "@/components/MigrationDialog";
import { ExportDialog, ImportDialog, CloneDialog, UnregisterDialog } from "@/components/DistroActionDialogs";
import type { TransitionKind } from "@/components/StatusBadge";
import { cn } from "@/lib/utils";
import {
  RefreshCw,
  Power,
  Search,
  LayoutGrid,
  LayoutList,
  Upload,
  Download,
  CheckCircle2,
  Loader2,
  X,
} from "lucide-react";

function areDistrosEqual(a: WslDistro[], b: WslDistro[]) {
  if (a.length !== b.length) return false;
  return a.every((left, index) => {
    const right = b[index];
    return (
      left.name === right.name &&
      left.status === right.status &&
      left.wsl_version === right.wsl_version &&
      left.distro_type === right.distro_type &&
      left.vhdx_path === right.vhdx_path &&
      left.vhdx_actual_bytes === right.vhdx_actual_bytes &&
      left.is_default === right.is_default &&
      left.default_user === right.default_user &&
      left.kernel_version === right.kernel_version &&
      left.is_docker_managed === right.is_docker_managed
    );
  });
}

function areDistrosCoreEqual(a: WslDistro[], b: WslDistro[]) {
  if (a.length !== b.length) return false;
  return a.every((left, index) => {
    const right = b[index];
    return (
      left.name === right.name &&
      left.status === right.status &&
      left.wsl_version === right.wsl_version &&
      left.is_default === right.is_default &&
      left.distro_type === right.distro_type &&
      left.is_docker_managed === right.is_docker_managed
    );
  });
}

function cleanupTransitioning(
  current: Record<string, TransitionKind>,
  list: Awaited<ReturnType<typeof getDistros>>
) {
  const next = { ...current };
  let changed = false;

  for (const name of Object.keys(next)) {
    const distro = list.find((d) => d.name === name);
    if (!distro) {
      delete next[name];
      changed = true;
      continue;
    }
    const kind = next[name];
    if (kind === "starting" && distro.status === "running") {
      delete next[name];
      changed = true;
    }
    if (
      (kind === "stopping" || kind === "terminating") &&
      distro.status === "stopped"
    ) {
      delete next[name];
      changed = true;
    }
  }

  return changed ? next : current;
}

function InstallingDots() {
  return (
    <div className="flex items-center gap-1.5">
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          className="h-2 w-2 rounded-full bg-primary animate-pulse"
          style={{ animationDelay: `${index * 180}ms` }}
        />
      ))}
    </div>
  );
}

async function resolveSystemdEnabled(name: string, cached: Record<string, boolean>) {
  if (cached[name] !== undefined) {
    return cached[name];
  }

  try {
    const conf = await getDistroSystemd(name);
    return conf.systemd;
  } catch {
    return false;
  }
}

export function Dashboard() {
  const { t } = useTranslation();
  const {
    distros,
    installingName,
    loading,
    error,
    setDistros,
    setInstallingName,
    setLoading,
    setError,
    updateDistroStatus,
  } = useDistroStore();
  const systemdStatus = useDistroStore((s) => s.systemdStatus);
  const { autoRefresh } = useSettingsStore();
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [onlineDistros, setOnlineDistros] = useState<OnlineDistro[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const onlineFetched = useRef(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [migrateTarget, setMigrateTarget] = useState<string | null>(null);
  const [exportTarget, setExportTarget] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [cloneTarget, setCloneTarget] = useState<string | null>(null);
  const [unregisterTarget, setUnregisterTarget] = useState<string | null>(null);
  const [wslAvailable, setWslAvailable] = useState(true);
  const manualRefreshing = useDistroStore((s) => s.manualRefreshing);
  const setManualRefreshing = useDistroStore((s) => s.setManualRefreshing);
  const initialLoadedRef = useRef(false);
  const noChangeCountRef = useRef(0);
  const transitioningRef = useRef<Record<string, TransitionKind>>({});
  const distrosRef = useRef<WslDistro[]>([]);
  const errorRef = useRef<string | null>(null);

  useEffect(() => {
    distrosRef.current = distros;
  }, [distros]);

  useEffect(() => {
    errorRef.current = error;
  }, [error]);

  const [transitioning, setTransitioning] = useState<
    Record<string, TransitionKind>
  >({});

  const refreshTrigger = useDistroStore((s) => s.refreshTrigger);

  const startTransition = useCallback(
    (name: string, kind: TransitionKind) => {
      setTransitioning((prev) => {
        const next = { ...prev, [name]: kind };
        transitioningRef.current = next;
        return next;
      });
      noChangeCountRef.current = 0;
    },
    []
  );

  const endTransition = useCallback((name: string) => {
    setTransitioning((prev) => {
      const next = { ...prev };
      delete next[name];
      transitioningRef.current = next;
      return next;
    });
  }, []);

  const updatePollingBackoff = useCallback((changed: boolean, forceFast = false) => {
    if (forceFast || changed) {
      noChangeCountRef.current = 0;
      return;
    }

    noChangeCountRef.current += 1;
  }, []);

  const refreshDistros = useCallback(async (mode: "initial" | "manual" | "silent" = "silent") => {
    const isInitial = mode === "initial";
    const isManual = mode === "manual";
    const startedAt = Date.now();

    if (isInitial && !initialLoadedRef.current) {
      setLoading(true);
    }
    if (isManual) {
      setManualRefreshing(true);
    }

    try {
      const list = await getDistros();
      setWslAvailable(true);
      if (errorRef.current !== null) {
        errorRef.current = null;
        setError(null);
      }

      const distrosChanged = mode === "silent"
        ? !areDistrosCoreEqual(distrosRef.current, list)
        : !areDistrosEqual(distrosRef.current, list);
      const nextTransitioning = cleanupTransitioning(transitioningRef.current, list);
      const transitionsChanged = nextTransitioning !== transitioningRef.current;

      if (distrosChanged) {
        distrosRef.current = list;
        setDistros(list);
      }

      if (transitionsChanged) {
        transitioningRef.current = nextTransitioning;
        setTransitioning(nextTransitioning);
      }

      initialLoadedRef.current = true;

      // 保存当前运行中发行版列表（用于 autoStartWsl 恢复）
      const runningNames = list.filter((d) => d.status === "running").map((d) => d.name);
      if (runningNames.length > 0) {
        localStorage.setItem("wsl-pier-last-running", JSON.stringify(runningNames));
      } else {
        localStorage.removeItem("wsl-pier-last-running");
      }

      updatePollingBackoff(distrosChanged || transitionsChanged, isManual);
    } catch (err) {
      const msg = String(err);
      // WSL 未安装时不反复报错
      if (msg.includes("not recognized") || msg.includes("0x80070002") || msg.includes("找不到") || msg.toLowerCase().includes("wsl")) {
        noChangeCountRef.current = 0;
        setWslAvailable(false);
        if (distrosRef.current.length > 0) {
          distrosRef.current = [];
          setDistros([]);
        }
        if (errorRef.current !== null) {
          errorRef.current = null;
          setError(null);
        }
      } else if (msg !== errorRef.current) {
        errorRef.current = msg;
        setError(msg);
      }
    } finally {
      if (isInitial) {
        setLoading(false);
      }
      if (isManual) {
        const elapsed = Date.now() - startedAt;
        const remaining = Math.max(0, 3000 - elapsed);
        if (remaining > 0) {
          await new Promise((resolve) => setTimeout(resolve, remaining));
        }
        setManualRefreshing(false);
      }
    }
  }, [setDistros, setLoading, setError, updatePollingBackoff]);

  useEffect(() => {
    queueMicrotask(() => refreshDistros("manual"));

    const unlisten = onStatusChange((event) => {
      updateDistroStatus(event.distro_name, event.new_status);
    });

    const interval = autoRefresh && wslAvailable ? setInterval(() => {
      refreshDistros("silent");
    }, 60000) : null;

    return () => {
      unlisten();
      if (interval) clearInterval(interval);
    };
  }, [refreshDistros, updateDistroStatus, wslAvailable, autoRefresh]);

  // 设置关闭、页面切换时触发刷新
  useEffect(() => {
    if (refreshTrigger > 0) {
      refreshDistros("manual");
    }
  }, [refreshTrigger, refreshDistros]);

  // 加载运行中发行版的 systemd 状态（用于 Dashboard 启动时选择正确的启动方式）
  const setSystemdStatus = useDistroStore((s) => s.setSystemdStatus);
  useEffect(() => {
    let cancelled = false;
    async function loadSystemd() {
      try {
        const list = await getDistros();
        if (cancelled) return;
        for (const d of list) {
          if (d.status === "running" && !d.is_docker_managed) {
            try {
              const conf = await getDistroSystemd(d.name);
              if (!cancelled) setSystemdStatus(d.name, conf.systemd);
            } catch {
              // 读取失败不阻塞
            }
          }
        }
      } catch {
        // 获取列表失败不阻塞
      }
    }
    loadSystemd();
    return () => { cancelled = true; };
  }, [setSystemdStatus]);

  const handleStart = async (name: string) => {
    startTransition(name, "starting");
    try {
      // 根据 systemd 状态选择启动方式：
      // systemd 启用 → 注入 tail -f /dev/null 保活
      // systemd 禁用 → 正常启动，按 WSL 默认行为终止
      const systemdEnabled = await resolveSystemdEnabled(name, systemdStatus);
      if (systemdEnabled) {
        await startDistroKeepalive(name);
      } else {
        await startDistro(name);
      }
      await refreshDistros();
    } catch (err) {
      setError(t("dashboard.startFailed", { error: err }));
      endTransition(name);
    }
  };

  const handleStop = async (name: string) => {
    startTransition(name, "stopping");
    try {
      await shutdownDistro(name);
      await refreshDistros();
    } catch (err) {
      setError(t("dashboard.stopFailed", { error: err }));
      endTransition(name);
    }
  };

  const handleTerminate = async (name: string) => {
    startTransition(name, "terminating");
    try {
      await terminateDistro(name);
      await refreshDistros();
    } catch (err) {
      setError(t("dashboard.terminateFailed", { error: err }));
      endTransition(name);
    }
  };

  const handleShutdownAll = async () => {
    const runningNames = distros
      .filter((d) => d.status === "running")
      .map((d) => d.name);
    for (const name of runningNames) {
      startTransition(name, "stopping");
    }
    try {
      await shutdownAll();
      await refreshDistros();
    } catch (err) {
      setError(t("dashboard.shutdownAllFailed", { error: err }));
    }
  };

  const handleSetDefault = async (name: string) => {
    try {
      await setDefaultDistro(name);
      await refreshDistros();
    } catch (err) {
      setError(t("dashboard.setDefaultFailed", { error: err }));
    }
  };

  const handleOpenTerminal = async (name: string) => {
    try {
      await openTerminal(name);
    } catch (err) {
      setError(t("dashboard.openTerminalFailed", { error: err }));
    }
  };

  const handleOpenVSCode = async (name: string) => {
    try {
      await openVSCode(name);
    } catch (err) {
      setError(t("dashboard.openVSCodeFailed", { error: err }));
    }
  };

  const handleOpenExplorer = async (name: string) => {
    try {
      await openExplorer(name);
    } catch (err) {
      setError(t("dashboard.openExplorerFailed", { error: err }));
    }
  };

  const filteredDistros = distros.filter(
    (d) =>
      d.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.distro_type.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const installedNames = new Set(distros.map((d) => d.name.toLowerCase()));
  const filteredOnline = onlineDistros.filter(
    (od) =>
      !installedNames.has(od.name.toLowerCase()) &&
      (od.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        od.friendly_name.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const fetchOnlineOnce = useCallback(async () => {
    if (onlineFetched.current) return;
    onlineFetched.current = true;
    setOnlineLoading(true);
    try {
      const list = await getOnlineDistros();
      setOnlineDistros(list);
    } catch (err) {
      console.error("获取在线发行版失败:", err);
    } finally {
      setOnlineLoading(false);
    }
  }, []);

  const handleInstall = async (name: string) => {
    setInstallingName(name);
    setSearchFocused(false);
    setSearchQuery("");

    try {
      await installDistro(name);

      const maxWait = 5 * 60 * 1000;
      const pollInterval = 3000;
      const deadline = Date.now() + maxWait;

      let found = false;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, pollInterval));
        try {
          const list = await getDistros();
          found = list.some((d) => d.name.toLowerCase() === name.toLowerCase());
          if (found) {
            setDistros(list);
            distrosRef.current = list;
            break;
          }
        } catch {
          // 轮询失败不中断
        }
      }

      if (!found) {
        setError(t("dashboard.installTimeout"));
      }
    } catch (err) {
      setError(t("dashboard.installFailed", { error: err }));
    } finally {
      setInstallingName(null);
      await refreshDistros();
    }
  };

  useEffect(() => {
    if (searchFocused) {
      fetchOnlineOnce();
    }
  }, [searchFocused, fetchOnlineOnce]);

  const runningCount = distros.filter((d) => d.status === "running").length;
  const totalCount = distros.length;

  return (
    <div className="flex flex-col h-full">
      {/* 工具栏 */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-border bg-background/50">
        <div className="flex items-center gap-4">
          <h1 className="text-base font-semibold text-foreground">{t("dashboard.title")}</h1>
          <span className="text-xs text-muted-foreground">
            {t("dashboard.runningCount", { running: runningCount, total: totalCount })}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* 搜索框 */}
          <div className="relative" ref={searchRef}>
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground z-10 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder={t("dashboard.searchPlaceholder")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              className="h-8 w-64 pl-8 pr-3 rounded-md bg-secondary border-0 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          {/* 视图切换 */}
          <div className="flex items-center rounded-md bg-secondary">
            <button
              onClick={() => setViewMode("grid")}
              className={cn(
                "p-1.5 rounded-l-md transition-colors",
                viewMode === "grid"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={cn(
                "p-1.5 rounded-r-md transition-colors",
                viewMode === "list"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <LayoutList className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 刷新 */}
          <button
            onClick={() => refreshDistros("manual")}
            disabled={manualRefreshing}
            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-50"
            title={t("common.refresh")}
          >
            <RefreshCw
              className={cn(
                "w-3.5 h-3.5",
                manualRefreshing && "animate-spin-slow"
              )}
            />
          </button>

          {/* 导入 */}
          <button
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            {t("dashboard.import")}
          </button>

          {/* 全部关闭 */}
          {runningCount > 0 && (
            <button
              onClick={handleShutdownAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors"
            >
              <Power className="w-3.5 h-3.5" />
              {t("dashboard.shutdownAll")}
            </button>
          )}
        </div>
      </div>

      {/* 错误提示 */}
      {error && (
        <div className="mx-6 mt-3 px-4 py-2.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs animate-fade-in">
          {error}
          <button
            onClick={() => setError(null)}
            className="ml-2 underline"
          >
            {t("common.close")}
          </button>
        </div>
      )}

      {/* 主内容区 */}
      <div className="flex-1 overflow-y-auto p-6">
        {searchFocused ? (
          <div className="space-y-6 animate-fade-in">
            <div className="flex items-center justify-between rounded-2xl border bg-card px-4 py-3 shadow-sm">
              <div>
                <h2 className="text-sm font-semibold text-foreground">{t("dashboard.searchPlaceholder")}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {searchQuery.trim() ? `“${searchQuery}”` : t("dashboard.searchAvailable")}
                </p>
              </div>
              <button
                onClick={() => {
                  setSearchFocused(false);
                  setSearchQuery("");
                  searchInputRef.current?.blur();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                {t("dashboard.backToHome")}
              </button>
            </div>

            {filteredDistros.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <CheckCircle2 className="w-4 h-4 text-green-400" />
                  {t("dashboard.searchInstalled")}
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {filteredDistros.map((distro) => (
                    <div
                      key={distro.name}
                      className="rounded-2xl border bg-card p-5 hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5 transition-all"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-foreground truncate">{distro.name}</h3>
                          <p className="text-xs text-muted-foreground mt-1">
                            {distro.distro_type} · WSL{distro.wsl_version}
                          </p>
                        </div>
                        <span className={cn(
                          "inline-flex items-center px-2 py-1 rounded-full text-[11px] font-medium",
                          distro.status === "running"
                            ? "bg-green-500/10 text-green-400"
                            : "bg-secondary text-muted-foreground"
                        )}>
                          {distro.status === "running" ? t("statusBadge.running") : t("statusBadge.stopped")}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Download className="w-4 h-4 text-primary" />
                {t("dashboard.searchAvailable")}
              </div>

              {onlineLoading ? (
                <div className="rounded-2xl border bg-card p-8 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto mb-3" />
                  <p className="text-sm text-muted-foreground">{t("dashboard.fetchingDistros")}</p>
                </div>
              ) : filteredOnline.length > 0 ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {filteredOnline.map((od) => {
                    const isInstalling = installingName === od.name;
                    return (
                      <div
                        key={od.name}
                        className="rounded-2xl border bg-card p-5 hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5 transition-all"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <h3 className="text-base font-semibold text-foreground truncate">{od.friendly_name}</h3>
                            <p className="text-xs text-muted-foreground mt-1 font-mono truncate">{od.name}</p>
                          </div>
                          <button
                            onClick={() => handleInstall(od.name)}
                            disabled={installingName !== null}
                            className={cn(
                              "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed",
                              isInstalling
                                ? "bg-primary/20 text-primary border border-primary/30"
                                : "bg-primary text-primary-foreground hover:bg-primary/90 hover:shadow-md hover:shadow-primary/20"
                            )}
                          >
                            {isInstalling ? (
                              <><Loader2 className="w-3.5 h-3.5 animate-spin" /> {t("dashboard.installing")}</>
                            ) : (
                              <><Download className="w-3.5 h-3.5" /> {t("dashboard.install")}</>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-2xl border bg-card p-8 text-center">
                  <Search className="w-8 h-8 text-muted-foreground/30 mx-auto mb-3" />
                  <p className="text-sm text-muted-foreground">{t("dashboard.noMatch")}</p>
                </div>
              )}
            </section>
          </div>
        ) : installingName ? (
          <div className="space-y-4 animate-fade-in">
            <div className="rounded-xl border-2 border-dashed border-primary/30 bg-primary/5 p-5 max-w-xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 text-primary animate-spin" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">{installingName}</h3>
                  <p className="text-xs text-primary mt-0.5">{t("dashboard.installingFromStore")}</p>
                </div>
              </div>
              <div className="mt-4 space-y-1.5">
                <div className="flex items-center gap-3">
                  <InstallingDots />
                  <p className="text-[11px] text-muted-foreground">
                    {t("dashboard.installAutoAppear")}
                  </p>
                </div>
                <p className="text-[11px] text-muted-foreground/80">
                  {t("dashboard.installNetworkTip")}
                </p>
              </div>
            </div>
          </div>
        ) : totalCount === 0 && !loading ? (
          <EmptyState
            wslAvailable={wslAvailable}
            onInstallWsl={() => {
              setWslAvailable(true);
              setSearchFocused(true);
              fetchOnlineOnce();
              requestAnimationFrame(() => searchInputRef.current?.focus());
            }}
            onImportDistro={() => setImportOpen(true)}
          />
        ) : (
          <div
            className={cn(
              viewMode === "grid"
                ? "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
                : "flex flex-col gap-3"
            )}
          >
            {filteredDistros.map((distro) => (
              <DistroCard
                key={distro.name}
                distro={distro}
                transitioning={transitioning[distro.name] || null}
                onStart={handleStart}
                onStop={handleStop}
                onTerminate={handleTerminate}
                onSetDefault={handleSetDefault}
                onOpenTerminal={handleOpenTerminal}
                onOpenExplorer={handleOpenExplorer}
                onOpenVSCode={handleOpenVSCode}
                onMigrate={(name) => setMigrateTarget(name)}
                onExport={(name) => setExportTarget(name)}
                onClone={(name) => setCloneTarget(name)}
                onUnregister={(name) => setUnregisterTarget(name)}
              />
            ))}

            {installingName && (
              <div className={cn(
                "rounded-xl border-2 border-dashed border-primary/30 bg-primary/5 p-4 animate-pulse-border",
                viewMode === "list" && "flex items-center gap-4"
              )}>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 text-primary animate-spin" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">{installingName}</h3>
                    <p className="text-xs text-primary mt-0.5">{t("dashboard.installingFromStore")}</p>
                  </div>
                </div>
                <div className="mt-3 space-y-1.5">
                  <div className="flex items-center gap-3">
                    <InstallingDots />
                    <p className="text-[10px] text-muted-foreground">
                      {t("dashboard.installAutoAppear")}
                    </p>
                  </div>
                  <p className="text-[10px] text-muted-foreground/80">
                    {t("dashboard.installNetworkTip")}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {loading && totalCount === 0 && !searchFocused && (
          <div className="flex items-center justify-center h-32">
            <RefreshCw className="w-5 h-5 text-muted-foreground animate-spin-slow" />
          </div>
        )}
      </div>

      {/* 迁移对话框 */}
      {migrateTarget && (
        <MigrationDialog
          open={!!migrateTarget}
          distroName={migrateTarget}
          onClose={() => setMigrateTarget(null)}
        />
      )}

      {/* 导出对话框 */}
      {exportTarget && (
        <ExportDialog
          open={!!exportTarget}
          distroName={exportTarget}
          onClose={() => setExportTarget(null)}
        />
      )}

      {/* 导入对话框 */}
      {importOpen && (
        <ImportDialog
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onDone={refreshDistros}
        />
      )}

      {/* 克隆对话框 */}
      {cloneTarget && (
        <CloneDialog
          open={!!cloneTarget}
          distroName={cloneTarget}
          onClose={() => {
            setCloneTarget(null);
            refreshDistros("silent");
          }}
        />
      )}

      {/* 注销对话框 */}
      {unregisterTarget && (
        <UnregisterDialog
          open={!!unregisterTarget}
          distroName={unregisterTarget}
          onClose={() => setUnregisterTarget(null)}
          onDone={refreshDistros}
        />
      )}
    </div>
  );
}
