import { useSettingsStore, type ThemeMode } from "@/stores/settings";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { supportedLanguages } from "@/i18n";
import {
  X,
  Monitor,
  Moon,
  Sun,
  Globe,
  Clock,
  Loader2,
} from "lucide-react";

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
    vmIdleTimeout,
    vmIdleTimeoutLoading,
    loadWslConfig,
    setVmIdleTimeoutOption,
  } = useSettingsStore();

  // 初始化自启动状态和 WSL 配置
  useEffect(() => {
    if (open) {
      initAutoStart();
      loadWslConfig();
    }
  }, [open, initAutoStart, loadWslConfig]);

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

            <SettingSection title={t("settings.wslGlobal")}>
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <div className="pt-0.5">
                    <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center">
                      <Clock className="w-4 h-4 text-muted-foreground" />
                    </div>
                  </div>
                  <IdleTimeoutControl
                    vmIdleTimeout={vmIdleTimeout}
                    loading={vmIdleTimeoutLoading}
                    onChange={setVmIdleTimeoutOption}
                  />
                </div>
              </div>
            </SettingSection>

            <SettingSection title={t("settings.about")}>
              <div className="rounded-xl border bg-card p-4 space-y-3">
                <div className="flex items-center gap-2.5">
                  <img src="/app-icon.png" alt="WSL Pier" className="w-8 h-8 rounded-lg" />
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">WSL Pier</h3>
                    <p className="text-[11px] text-muted-foreground">v0.1.0</p>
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
// vmIdleTimeout 预设选项
// ============================================

const IDLE_PRESETS = [
  { ms: -1, labelKey: "settings.idleOptDefault" },     // 删除配置项,恢复 WSL 默认
  { ms: 60000, labelKey: "settings.idleOpt1Min" },
  { ms: 180000, labelKey: "settings.idleOpt3Min" },
  { ms: 300000, labelKey: "settings.idleOpt5Min" },
  { ms: 600000, labelKey: "settings.idleOpt10Min" },
  { ms: 1800000, labelKey: "settings.idleOpt30Min" },
  { ms: 3600000, labelKey: "settings.idleOpt1Hour" },
  { ms: 43200000, labelKey: "settings.idleOpt12Hour" },
  { ms: 86400000, labelKey: "settings.idleOpt1Day" },
  { ms: 604800000, labelKey: "settings.idleOpt7Day" },
  { ms: 0, labelKey: "settings.idleOptNever" },       // 永不休眠
  { ms: -2, labelKey: "settings.idleOptCustom" },      // 自定义
] as const;

/** 根据当前 vmIdleTimeout 值推算下拉选中的 ms 编码 */
function resolveSelectMs(currentMs: number | null): number {
  if (currentMs === null) return -1;
  // 检查是否匹配某个预设
  const match = IDLE_PRESETS.find((p) => p.ms === currentMs);
  if (match) return match.ms;
  // 不匹配任何预设 → 自定义
  return -2;
}

/** 毫秒格式化为可读时长 */
function msToReadable(ms: number): string {
  if (ms <= 0) return "";
  if (ms < 60000) return `${ms / 1000} 秒`;
  if (ms < 3600000) return `${ms / 60000} 分钟`;
  if (ms < 86400000) return `${ms / 3600000} 小时`;
  return `${ms / 86400000} 天`;
}

interface IdleTimeoutControlProps {
  vmIdleTimeout: number | null;
  loading: boolean;
  onChange: (ms: number | null) => Promise<void>;
}

function IdleTimeoutControl({ vmIdleTimeout, loading, onChange }: IdleTimeoutControlProps) {
  const { t } = useTranslation();

  // 用本地 state 追踪用户是否主动选了“自定义”，不从 store 值反推
  const [customMode, setCustomMode] = useState(() => {
    // 打开面板时，如果当前值不匹配任何预设，自动进入自定义模式
    return vmIdleTimeout !== null && vmIdleTimeout > 0 && resolveSelectMs(vmIdleTimeout) === -2;
  });

  // 仅当 store 值变化时，检查是否需要退出自定义模式
  // 绝对不能把 customMode 放进依赖数组，否则选自定义后 useEffect 会立刻把状态重置回去
  const prevTimeoutRef = useRef(vmIdleTimeout);
  useEffect(() => {
    if (!customMode) return;
    // 只在 store 值真正变化时才检查（避免 React re-render 触发误判）
    if (vmIdleTimeout !== prevTimeoutRef.current) {
      prevTimeoutRef.current = vmIdleTimeout;
      const resolved = resolveSelectMs(vmIdleTimeout);
      if (resolved !== -2) setCustomMode(false);
    }
  }, [vmIdleTimeout, customMode]);

  const selectMs = customMode ? -2 : resolveSelectMs(vmIdleTimeout);
  const isCustom = selectMs === -2;

  // 自定义输入的临时状态
  const [customValue, setCustomValue] = useState(() => {
    if (vmIdleTimeout !== null && vmIdleTimeout > 0) {
      if (vmIdleTimeout % 86400000 === 0) return { num: vmIdleTimeout / 86400000, unit: "day" as const };
      if (vmIdleTimeout % 3600000 === 0) return { num: vmIdleTimeout / 3600000, unit: "hour" as const };
      return { num: vmIdleTimeout / 60000, unit: "min" as const };
    }
    return { num: 1, unit: "hour" as const };
  });

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = Number(e.target.value);
    if (val === -2) {
      // 选了自定义：只切模式，不调 onChange，等用户输入后才写入
      setCustomMode(true);
    } else {
      // 选了预设：退出自定义模式，直接写入
      setCustomMode(false);
      if (val === -1) {
        onChange(null);
      } else {
        onChange(val);
      }
    }
  };

  const handleCustomApply = () => {
    const ms = customValueToMs(customValue.num, customValue.unit);
    if (ms > 0) onChange(ms);
  };

  return (
    <div className="flex-1 min-w-0">
      <div className="text-xs font-medium text-foreground">
        {t("settings.vmIdleTimeout")}
      </div>
      <div className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
        {t("settings.vmIdleTimeoutDesc")}
      </div>
      <div className="mt-2.5 space-y-2">
        <div className="flex items-center gap-2">
          <select
            value={selectMs}
            disabled={loading}
            onChange={handleSelectChange}
            className={cn(
              "h-8 px-2.5 rounded-md bg-secondary border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary transition-colors",
              loading && "opacity-60 cursor-not-allowed"
            )}
          >
            {IDLE_PRESETS.map(({ ms, labelKey }) => (
              <option key={ms} value={ms}>
                {t(labelKey)}
              </option>
            ))}
          </select>
          {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
        </div>

        {/* 自定义输入区域 */}
        {isCustom && (
          <div className="flex items-center gap-1.5 pl-0.5">
            <input
              type="number"
              min={1}
              max={9999}
              value={customValue.num}
              onChange={(e) => {
                const num = Math.max(1, Math.min(9999, Number(e.target.value) || 1));
                setCustomValue((prev) => ({ ...prev, num }));
              }}
              onBlur={handleCustomApply}
              onKeyDown={(e) => e.key === "Enter" && handleCustomApply()}
              className="w-16 h-7 px-2 rounded-md bg-secondary border border-border text-xs text-foreground text-center focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <select
              value={customValue.unit}
              onChange={(e) => {
                const unit = e.target.value as "min" | "hour" | "day";
                setCustomValue((prev) => {
                  const ms = customValueToMs(prev.num, unit);
                  if (ms > 0) onChange(ms);
                  return { ...prev, unit };
                });
              }}
              className="h-7 px-2 rounded-md bg-secondary border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="min">{t("settings.idleUnitMin")}</option>
              <option value="hour">{t("settings.idleUnitHour")}</option>
              <option value="day">{t("settings.idleUnitDay")}</option>
            </select>
          </div>
        )}

        {/* 底部提示 */}
        <p className="text-[10px] text-muted-foreground">
          {vmIdleTimeout === null
            ? t("settings.idleHintDefault")
            : vmIdleTimeout === 0
            ? t("settings.idleHintNever")
            : t("settings.idleHintCustom", { duration: msToReadable(vmIdleTimeout) || `${vmIdleTimeout}ms` })}
        </p>
      </div>
    </div>
  );
}

/** 将数值+单位转换为毫秒 */
function customValueToMs(num: number, unit: "min" | "hour" | "day"): number {
  const safeNum = Math.max(1, Math.min(9999, num));
  switch (unit) {
    case "min": return safeNum * 60000;
    case "hour": return safeNum * 3600000;
    case "day": return safeNum * 86400000;
  }
}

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
