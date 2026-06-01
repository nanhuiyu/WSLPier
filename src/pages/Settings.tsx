import { useSettingsStore, type ThemeMode } from "@/stores/settings";
import { cn } from "@/lib/utils";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { supportedLanguages } from "@/i18n";
import {
  X,
  Monitor,
  Moon,
  Sun,
  Globe,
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
  } = useSettingsStore();

  // 初始化自启动状态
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
