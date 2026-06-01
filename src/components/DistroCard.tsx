import type { WslDistro } from "@/lib/tauri";
import { cn, formatBytes } from "@/lib/utils";
import { StatusBadge, type TransitionKind } from "./StatusBadge";
import { DistroIcon } from "./DistroIcon";
import { useTranslation } from "react-i18next";
import {
  Play,
  Square,
  Power,
  Terminal,
  FolderOpen,
  Code2,
  Star,
  Trash2,
  Copy,
  ArrowRightLeft,
  Download,
  ShieldAlert,
} from "lucide-react";

interface DistroCardProps {
  distro: WslDistro;
  transitioning?: TransitionKind | null;
  onStart?: (name: string) => void;
  onStop?: (name: string) => void;
  onTerminate?: (name: string) => void;
  onOpenTerminal?: (name: string) => void;
  onOpenExplorer?: (name: string) => void;
  onOpenVSCode?: (name: string) => void;
  onSetDefault?: (name: string) => void;
  onMigrate?: (name: string) => void;
  onExport?: (name: string) => void;
  onClone?: (name: string) => void;
  onUnregister?: (name: string) => void;
}

export function DistroCard({
  distro,
  transitioning,
  onStart,
  onStop,
  onTerminate,
  onOpenTerminal,
  onOpenExplorer,
  onOpenVSCode,
  onSetDefault,
  onMigrate,
  onExport,
  onClone,
  onUnregister,
}: DistroCardProps) {
  const { t } = useTranslation();
  const isRunning = distro.status === "running";
  const isTransitioning = !!transitioning;
  const isDockerManaged = distro.is_docker_managed;

  return (
    <div
      className={cn(
        "group relative rounded-xl border bg-card p-4 transition-all duration-200",
        "hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5",
        isRunning && "border-status-running/20"
      )}
    >
      {/* 默认标记 */}
      {distro.is_default && (
        <div className="absolute -top-1.5 -right-1.5">
          <span className="inline-flex items-center gap-0.5 rounded-full bg-primary/20 px-2 py-0.5 text-[10px] font-medium text-primary">
            <Star className="w-2.5 h-2.5 fill-current" />
            {t("distroCard.default")}
          </span>
        </div>
      )}

      {/* 头部：图标 + 名称 + 状态 */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-secondary flex items-center justify-center">
            <DistroIcon
              distroType={distro.distro_type}
              name={distro.name}
              size="md"
            />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground leading-tight">
              {distro.name}
            </h3>
            <div className="flex items-center gap-2 mt-0.5">
              <StatusBadge
                status={distro.status}
                transitioning={transitioning}
              />
              <span className="text-[10px] text-muted-foreground">
                WSL{distro.wsl_version}
              </span>
              {isDockerManaged && (
                <span
                  className="docker-managed-pill inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                  title={t("distroCard.dockerManagedTooltip")}
                >
                  <ShieldAlert className="w-2.5 h-2.5" />
                  {t("distroCard.dockerManaged")}
                </span>
              )}
            </div>
          </div>
        </div>

      </div>

      {/* 信息区域 */}
      <div className="space-y-1.5 mb-3 text-xs">
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
          <InfoRow label={t("distroCard.version")} value={`WSL${distro.wsl_version}`} />
          <InfoRow label={t("distroCard.disk")} value={formatBytes(distro.vhdx_actual_bytes)} />
          <InfoRow label={t("distroCard.user")} value={distro.default_user || t("distroCard.runToSee")} />
          <InfoRow label={t("distroCard.kernel")} value={distro.kernel_version || t("distroCard.runToSee")} />
        </div>
        <InfoRow label={t("distroCard.location")} value={shortPath(distro.vhdx_path)} />
      </div>

        {isDockerManaged && (
          <div className="docker-managed-warning mb-3 flex items-start gap-2 rounded-lg px-3 py-2 text-[11px] leading-relaxed">
            <ShieldAlert className="docker-managed-warning-icon mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
            <span>
              <strong className="font-semibold">{t("distroCard.dockerManagedWarning")}</strong>
              {t("distroCard.dockerManagedWarningDesc")}
            </span>
          </div>
        )}

      {/* 操作按钮 */}
      <div className="flex flex-wrap items-center gap-1.5">
        {isRunning ? (
          <>
            <ActionButton
              icon={<Square className="w-3.5 h-3.5" />}
              label={t("distroCard.stop")}
              onClick={() => onStop?.(distro.name)}
            />
            <ActionButton
              icon={<Terminal className="w-3.5 h-3.5" />}
              label={t("distroCard.terminal")}
              primary
              onClick={() => onOpenTerminal?.(distro.name)}
            />
            <ActionButton
              icon={<Code2 className="w-3.5 h-3.5" />}
              label={t("distroCard.vscode")}
              onClick={() => onOpenVSCode?.(distro.name)}
            />
            <ActionButton
              icon={<FolderOpen className="w-3.5 h-3.5" />}
              label={t("distroCard.files")}
              onClick={() => onOpenExplorer?.(distro.name)}
            />
            <ActionButton
              icon={<Power className="w-3.5 h-3.5 text-destructive" />}
              label=""
              onClick={() => onTerminate?.(distro.name)}
              title={t("distroCard.forceTerminate")}
            />
          </>
        ) : (
          <>
            <ActionButton
              icon={<Play className="w-3.5 h-3.5" />}
              label={t("distroCard.start")}
              primary
              onClick={() => onStart?.(distro.name)}
            />
          </>
        )}

        <div className="mx-0.5 h-5 w-px bg-border" />

        <ActionButton
          icon={<Star className="w-3.5 h-3.5" />}
          label={t("distroCard.setDefault")}
          onClick={() => onSetDefault?.(distro.name)}
          disabled={isTransitioning || distro.is_default}
          title={distro.is_default ? t("distroCard.isDefaultTooltip") : t("distroCard.setDefaultTooltip")}
        />
        <ActionButton
          icon={<ArrowRightLeft className="w-3.5 h-3.5" />}
          label={t("distroCard.migrate")}
          onClick={() => onMigrate?.(distro.name)}
          disabled={isTransitioning || isDockerManaged}
          title={isDockerManaged ? t("distroCard.migrateDockerTooltip") : t("distroCard.migrateTooltip")}
        />
        <ActionButton
          icon={<Download className="w-3.5 h-3.5" />}
          label={t("distroCard.export")}
          onClick={() => onExport?.(distro.name)}
          disabled={isTransitioning}
        />
        <ActionButton
          icon={<Copy className="w-3.5 h-3.5" />}
          label={t("distroCard.clone")}
          onClick={() => onClone?.(distro.name)}
          disabled={isTransitioning || isDockerManaged}
          title={isDockerManaged ? t("distroCard.cloneDockerTooltip") : t("distroCard.clone")}
        />
        <ActionButton
          icon={<Trash2 className="w-3.5 h-3.5" />}
          label={t("distroCard.unregister")}
          onClick={() => onUnregister?.(distro.name)}
          disabled={isTransitioning || isDockerManaged}
          destructive
          title={isDockerManaged ? t("distroCard.unregisterDockerTooltip") : t("distroCard.unregisterTooltip")}
        />
      </div>
    </div>
  );
}

// ============================================
// 内部子组件
// ============================================

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-1.5 overflow-hidden">
      <span className="text-muted-foreground flex-shrink-0">{label}</span>
      <span className="text-foreground truncate" title={value}>
        {value}
      </span>
    </div>
  );
}

function ActionButton({
  icon,
  label,
  onClick,
  primary,
  title,
  disabled,
  destructive,
}: {
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  primary?: boolean;
  title?: string;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <button
      onClick={disabled ? undefined : onClick}
      title={title || label}
      disabled={disabled}
      className={cn(
        "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        primary
          ? "bg-primary text-primary-foreground hover:bg-primary/90"
          : destructive
          ? "bg-destructive/10 text-destructive hover:bg-destructive/15"
          : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
      )}
    >
      {icon}
      {label && <span>{label}</span>}
    </button>
  );
}

function shortPath(p: string): string {
  if (!p) return "";
  if (p.length <= 30) return p;
  const parts = p.replace(/\//g, "\\").split("\\");
  if (parts.length <= 3) return p;
  return `${parts[0]}\\...\\${parts[parts.length - 1]}`;
}
