import { useSettingsStore } from "@/stores/settings";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { supportedLanguages } from "@/i18n";
import {
  X,
  Monitor,
  Moon,
  Sun,
  Globe,
  Server,
  Loader2,
  AlertCircle,
  Check,
} from "lucide-react";
import {
  getDistros,
  getDistroSystemd,
  setDistroSystemd,
  shutdownAll,
  startDistro,
  startDistroKeepalive,
} from "@/lib/tauri";
import { useDistroStore } from "@/stores/distro";

interface SettingsProps {
  open: boolean;
  onClose: () => void;
}

export function Settings({ open, onClose }: SettingsProps) {
  const { t } = useTranslation();
  const {
    theme,
    setTheme,
    language,
    setLanguage,
    autoRefresh,
    setAutoRefresh,
    minimizeToTray,
    setMinimizeToTray,
    autoStartWsl,
    setAutoStartWsl,
    autoStartApp,
    setAutoStartApp,
    initAutoStart,
  } = useSettingsStore();

  useEffect(() => {
    if (open) {
      initAutoStart();
    }
  }, [open, initAutoStart]);

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
      />

      <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-lg mx-4 rounded-xl border bg-card shadow-2xl animate-fade-in">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
            <h2 className="text-sm font-semibold text-foreground">{t("settings.title")}</h2>
            <button
              onClick={onClose}
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-5 py-4 space-y-5 max-h-[70vh] overflow-y-auto">
            <SettingSection title={t("settings.appearance")}>
              <div className="flex items-center gap-2">
                {(
                  [
                    { value: "light", label: t("settings.light"), icon: Sun },
                    { value: "dark", label: t("settings.dark"), icon: Moon },
                    { value: "system", label: t("settings.system"), icon: Monitor },
                  ] as const
                ).map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    onClick={() => setTheme(value)}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors",
                      theme === value
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
                    )}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            </SettingSection>

            <SettingSection title={t("settings.language")}>
              <div className="flex items-center gap-2">
                <Globe className="w-3.5 h-3.5 text-muted-foreground" />
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="h-8 px-3 rounded-md bg-secondary border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {supportedLanguages.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>
            </SettingSection>

            <SettingSection title={t("settings.refreshInterval")}>
              <ToggleItem
                label={t("settings.autoRefresh")}
                description={t("settings.autoRefreshDesc")}
                checked={autoRefresh}
                onChange={setAutoRefresh}
              />
            </SettingSection>

            <SettingSection title={t("settings.behavior")}>
              <ToggleItem
                label={t("settings.minimizeToTray")}
                description={t("settings.minimizeToTrayDesc")}
                checked={minimizeToTray}
                onChange={setMinimizeToTray}
              />
              <ToggleItem
                label={t("settings.autoStartWsl")}
                description={t("settings.autoStartWslDesc")}
                checked={autoStartWsl}
                onChange={setAutoStartWsl}
              />
            </SettingSection>

            <SettingSection title={t("settings.systemIntegration")}>
              <ToggleItem
                label={t("settings.autoStartApp")}
                description={t("settings.autoStartAppDesc")}
                checked={autoStartApp}
                onChange={(v) => setAutoStartApp(v)}
              />
            </SettingSection>

            <SettingSection title={t("settings.wslKeepAlive")}>
              <WslSystemdPanel />
            </SettingSection>

            <SettingSection title={t("settings.about")}>
              <div className="rounded-xl border bg-card p-4 space-y-3">
                <div className="flex items-center gap-2.5">
                  <img src="/app-icon.png" alt="WSL Pier" className="w-8 h-8 rounded-lg" />
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">WSL Pier</h3>
                    <p className="text-[11px] text-muted-foreground">v0.2.0</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("settings.aboutDesc")}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    t("settings.tagDistros"),
                    t("settings.tagPortForward"),
                    t("settings.tagProxySync"),
                    t("settings.tagHealthCheck"),
                    t("settings.tagSafeMigrate"),
                  ].map((tag) => (
                    <span key={tag} className="inline-flex items-center px-2 py-0.5 rounded-md bg-secondary text-[10px] text-muted-foreground">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </SettingSection>
          </div>
        </div>
      </div>
    </>
  );
}

// ============================================
// WSL systemd 常驻运行管理面板
// ============================================

interface DistroSystemdState {
  name: string;
  systemd: boolean;
  loading: boolean;
  isDockerManaged: boolean;
  isRunning: boolean;
  error: string | null;
}

function WslSystemdPanel() {
  const { t } = useTranslation();
  const setSystemdStatus = useDistroStore((s) => s.setSystemdStatus);
  const [distros, setDistros] = useState<DistroSystemdState[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rebootHint, setRebootHint] = useState<string | null>(null);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [restarting, setRestarting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setInitialLoading(true);
      setLoadError(null);
      try {
        const list = await getDistros();
        const states = await Promise.all(
          list.map(async (d): Promise<DistroSystemdState> => {
            if (d.is_docker_managed) {
              return {
                name: d.name,
                systemd: false,
                loading: false,
                isDockerManaged: true,
                isRunning: d.status === "running",
                error: null,
              };
            }
            try {
              const conf = await getDistroSystemd(d.name);
              setSystemdStatus(d.name, conf.systemd);
              return {
                name: d.name,
                systemd: conf.systemd,
                loading: false,
                isDockerManaged: false,
                isRunning: d.status === "running",
                error: null,
              };
            } catch (err) {
              return {
                name: d.name,
                systemd: false,
                loading: false,
                isDockerManaged: false,
                isRunning: d.status === "running",
                error: String(err),
              };
            }
          })
        );
        if (!cancelled) setDistros(states);
      } catch (err) {
        if (!cancelled) setLoadError(String(err));
      } finally {
        if (!cancelled) setInitialLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [setSystemdStatus]);

  const handleToggle = async (name: string, enabled: boolean) => {
    setDistros((prev) =>
      prev.map((d) => (d.name === name ? { ...d, loading: true, error: null } : d))
    );
    try {
      await setDistroSystemd(name, enabled);
      setDistros((prev) =>
        prev.map((d) => (d.name === name ? { ...d, systemd: enabled, loading: false } : d))
      );
      setRebootHint(name);
      setVerificationMessage(null);
    } catch (err) {
      setDistros((prev) =>
        prev.map((d) =>
          d.name === name ? { ...d, loading: false, error: String(err) } : d
        )
      );
    }
  };

  const handleRestartWsl = async () => {
    if (!rebootHint) return;
    const targetName = rebootHint;
    setRestarting(true);
    try {
      // 1. 彻底关闭整个 WSL 子系统，确保 /etc/wsl.conf 变更真正生效
      await shutdownAll();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      // 2. 根据新的 systemd 状态选择启动方式
      const currentDistro = distros.find((d) => d.name === targetName);
      if (currentDistro?.systemd) {
        await startDistroKeepalive(targetName);
      } else {
        await startDistro(targetName);
      }

      setRebootHint(null);

      // 3. 验证 systemd 是否真的生效
      try {
        const conf = await getDistroSystemd(targetName);
        setSystemdStatus(targetName, conf.systemd);
        if (conf.systemd) {
          setVerificationMessage(`已确认 ${targetName} 的 systemd 常驻设置生效。`);
        } else {
          setVerificationMessage(`已重启 ${targetName}，但 systemd 读取结果仍为关闭。建议再手动执行一次 WSL 完整重启。`);
        }
      } catch (err) {
        setVerificationMessage(`已重启 ${targetName}，但无法读取 systemd 状态：${String(err)}`);
      }

      // 4. 刷新列表并更新 systemd 状态
      const list = await getDistros();
      const states = await Promise.all(
        list.map(async (d): Promise<DistroSystemdState> => {
          if (d.is_docker_managed) {
            return { name: d.name, systemd: false, loading: false, isDockerManaged: true, isRunning: d.status === "running", error: null };
          }
          try {
            const conf = await getDistroSystemd(d.name);
            setSystemdStatus(d.name, conf.systemd);
            return { name: d.name, systemd: conf.systemd, loading: false, isDockerManaged: false, isRunning: d.status === "running", error: null };
          } catch (err) {
            return { name: d.name, systemd: false, loading: false, isDockerManaged: false, isRunning: d.status === "running", error: String(err) };
          }
        })
      );
      setDistros(states);
    } catch (err) {
      console.error("重启失败:", err);
    } finally {
      setRestarting(false);
    }
  };

  if (initialLoading) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        {t("settings.systemdLoading")}
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-[11px] text-destructive leading-relaxed">
        {loadError}
      </div>
    );
  }

  if (distros.length === 0) {
    return (
      <p className="text-[11px] text-muted-foreground py-1">
        {t("settings.systemdNoDistros")}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2.5 p-3 rounded-lg bg-secondary/50">
        <Server className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          {t("settings.systemdDesc")}
        </p>
      </div>

      {verificationMessage && (
        <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/20">
          <p className="text-[11px] text-sky-700 dark:text-sky-300 leading-relaxed">
            {verificationMessage}
          </p>
        </div>
      )}


      {distros.map((d) => (
        <div key={d.name} className="space-y-1 py-1.5 px-1">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={cn(
                  "w-2 h-2 rounded-full shrink-0",
                  d.systemd ? "bg-green-500" : "bg-muted-foreground/30"
                )}
              />
              <span className="text-xs font-medium text-foreground truncate">{d.name}</span>
              {d.isDockerManaged && (
                <span className="text-[10px] text-muted-foreground shrink-0">
                  {t("settings.systemdDockerManaged")}
                </span>
              )}
              {!d.isDockerManaged && !d.isRunning && !d.systemd && (
                <span className="text-[10px] text-muted-foreground shrink-0">
                  {t("settings.systemdStoppedHint")}
                </span>
              )}
              {d.systemd && !d.isDockerManaged && (
                <span className="text-[10px] text-green-600 dark:text-green-400 flex items-center gap-0.5 shrink-0">
                  <Check className="w-3 h-3" />
                  {t("settings.systemdActive")}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {d.loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
              ) : (
                <button
                  disabled={d.isDockerManaged}
                  onClick={() => handleToggle(d.name, !d.systemd)}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors",
                    d.isDockerManaged
                      ? "bg-secondary/50 text-muted-foreground cursor-not-allowed"
                      : d.systemd
                      ? "bg-secondary text-secondary-foreground hover:bg-secondary/80"
                      : "bg-primary text-primary-foreground hover:bg-primary/90"
                  )}
                >
                  {d.systemd ? t("settings.systemdDisable") : t("settings.systemdEnable")}
                </button>
              )}
            </div>
          </div>
          {d.error && !d.isDockerManaged && (
            <div className="pl-4 text-[10px] text-destructive leading-relaxed break-words">
              {d.error}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ============================================
// 通用子组件
// ============================================

function SettingSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h3 className="text-xs font-medium text-muted-foreground mb-2.5">
        {title}
      </h3>
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}

function ToggleItem({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 cursor-pointer group">
      <div className="pt-0.5">
        <div
          onClick={() => onChange(!checked)}
          className={cn(
            "relative w-9 h-5 rounded-full transition-colors",
            checked ? "bg-primary" : "bg-secondary"
          )}
        >
          <div
            className={cn(
              "absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform shadow-sm",
              checked ? "translate-x-[18px]" : "translate-x-[2px]"
            )}
          />
        </div>
      </div>
      <div>
        <div className="text-xs font-medium text-foreground group-hover:text-primary transition-colors">
          {label}
        </div>
        {description && (
          <div className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
            {description}
          </div>
        )}
      </div>
    </label>
  );
}
