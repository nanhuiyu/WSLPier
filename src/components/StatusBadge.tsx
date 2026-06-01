import type { DistroStatus } from "@/lib/tauri";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";

/** 过渡态类型 */
export type TransitionKind = "starting" | "stopping" | "terminating";

interface StatusBadgeProps {
  status: DistroStatus;
  /** 可选的过渡态：正在启动 / 正在关闭 / 正在终止 */
  transitioning?: TransitionKind | null;
  className?: string;
}

const statusConfig: Record<
  DistroStatus,
  { labelKey: string; color: string; dotColor: string }
> = {
  running: {
    labelKey: "statusBadge.running",
    color: "text-status-running",
    dotColor: "bg-status-running",
  },
  stopped: {
    labelKey: "statusBadge.stopped",
    color: "text-muted-foreground",
    dotColor: "bg-muted-foreground",
  },
  installing: {
    labelKey: "statusBadge.installing",
    color: "text-status-installing",
    dotColor: "bg-status-installing",
  },
  exporting: {
    labelKey: "statusBadge.exporting",
    color: "text-blue-400",
    dotColor: "bg-blue-400",
  },
  error: {
    labelKey: "statusBadge.error",
    color: "text-status-error",
    dotColor: "bg-status-error",
  },
};

const transitionConfig: Record<TransitionKind, { labelKey: string; color: string }> = {
  starting: { labelKey: "statusBadge.starting", color: "text-amber-400" },
  stopping: { labelKey: "statusBadge.stopping", color: "text-amber-400" },
  terminating: { labelKey: "statusBadge.terminating", color: "text-destructive" },
};

export function StatusBadge({
  status,
  transitioning,
  className,
}: StatusBadgeProps) {
  const { t } = useTranslation();

  // 过渡态覆盖
  if (transitioning) {
    const config = transitionConfig[transitioning];
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 text-xs font-medium",
          config.color,
          className
        )}
      >
        <Loader2 className="w-3 h-3 animate-spin" />
        {t(config.labelKey)}
      </span>
    );
  }

  const config = statusConfig[status];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium",
        config.color,
        className
      )}
    >
      <span
        className={cn(
          "inline-block w-1.5 h-1.5 rounded-full",
          config.dotColor,
          status === "running" && "animate-pulse-dot"
        )}
      />
      {t(config.labelKey)}
    </span>
  );
}
