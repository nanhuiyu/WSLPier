import { useState, useEffect, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  migrateDistro,
  cancelMigration,
  onMigrationProgress,
  pickFolder,
  sendNotification,
  type MigrationState,
  type MigrationPhase,
} from "@/lib/tauri";
import { cn, formatBytes, formatDuration } from "@/lib/utils";
import {
  X,
  ArrowRightLeft,
  FolderOpen,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  Shield,
  Upload,
  Download,
  Cog,
  Trash2,
  type LucideIcon,
} from "lucide-react";

// ============================================
// 阶段配置
// ============================================

const getPhaseConfig = (t: (key: string) => string): Record<
  MigrationPhase,
  { label: string; icon: LucideIcon; color: string }
> => ({
  preparing: { label: t("migration.phases.preparing"), icon: Cog, color: "text-muted-foreground" },
  pre_checking: { label: t("migration.phases.pre_checking"), icon: Shield, color: "text-blue-400" },
  shutting_down: { label: t("migration.phases.shutting_down"), icon: XCircle, color: "text-amber-400" },
  exporting: { label: t("migration.phases.exporting"), icon: Upload, color: "text-primary" },
  unregistering: { label: t("migration.phases.unregistering"), icon: Trash2, color: "text-orange-400" },
  importing: { label: t("migration.phases.importing"), icon: Download, color: "text-cyan-400" },
  cleaning: { label: t("migration.phases.cleaning"), icon: Trash2, color: "text-orange-400" },
  done: { label: t("migration.phases.done"), icon: CheckCircle2, color: "text-green-400" },
  failed: { label: t("migration.phases.failed"), icon: XCircle, color: "text-destructive" },
  cancelled: { label: t("migration.phases.cancelled"), icon: XCircle, color: "text-muted-foreground" },
});

// 所有执行阶段（不含终态）
const activePhases: MigrationPhase[] = [
  "preparing",
  "pre_checking",
  "shutting_down",
  "exporting",
  "unregistering",
  "importing",
  "cleaning",
];

// ============================================
// 主组件
// ============================================

interface MigrationDialogProps {
  open: boolean;
  distroName: string;
  onClose: () => void;
}

type DialogStep = "config" | "running" | "result";

export function MigrationDialog({
  open,
  distroName,
  onClose,
}: MigrationDialogProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState<DialogStep>("config");
  const [targetDir, setTargetDir] = useState("");
  const [deleteSource, setDeleteSource] = useState(true);
  const [state, setState] = useState<MigrationState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const jobIdRef = useRef<string | null>(null);

  // 重置状态
  const reset = useCallback(() => {
    setStep("config");
    setTargetDir("");
    setDeleteSource(true);
    setState(null);
    jobIdRef.current = null;
    setError(null);
  }, []);

  // 打开时重置
  useEffect(() => {
    if (open) queueMicrotask(reset);
  }, [open, reset]);

  // 监听迁移进度事件
  useEffect(() => {
    if (step !== "running") return;

    const unlisten = onMigrationProgress((s) => {
      setState(s);

      // 终态检测
      if (s.phase === "done" || s.phase === "failed" || s.phase === "cancelled") {
        setStep("result");
        if (s.error) setError(s.error);
        // 发送系统通知
        if (s.phase === "done") {
          sendNotification(t("migration.notifySuccess"), t("migration.notifySuccessBody", { name: distroName })).catch(() => {});
        } else if (s.phase === "failed") {
          sendNotification(t("migration.notifyFailed"), t("migration.notifyFailedBody", { name: distroName, error: s.error || t("migration.unknownError") })).catch(() => {});
        }
      }
    });

    return unlisten;
  }, [step, distroName, t]);

  // 发起迁移
  const handleStart = async () => {
    if (!targetDir.trim()) {
      setError(t("migration.config.enterTarget"));
      return;
    }

    setError(null);
    setStep("running");

    try {
      const id = await migrateDistro(distroName, targetDir.trim(), deleteSource);
      jobIdRef.current = id;
    } catch (err) {
      setError(String(err));
      setStep("config");
    }
  };

  // 取消迁移
  const handleCancel = async () => {
    if (jobIdRef.current) {
      try {
        await cancelMigration(jobIdRef.current);
      } catch {
        // 忽略取消失败
      }
    }
  };

  // 关闭对话框
  const handleClose = () => {
    if (step === "running") {
      // 运行中不允许直接关闭，必须先取消
      return;
    }
    onClose();
  };

  if (!open) return null;

  return (
    <>
      {/* 背景遮罩 */}
      <div
        className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-fade-in"
        onClick={handleClose}
      />

      {/* 对话框 */}
      <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-xl mx-4 rounded-xl border bg-card shadow-2xl animate-fade-in overflow-hidden">
          {/* 标题栏 */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">
                {t("migration.title", { name: distroName })}
              </h2>
            </div>
            {step !== "running" && (
              <button
                onClick={handleClose}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* 内容区 */}
          <div className="px-5 py-4">
            {step === "config" && (
              <ConfigStep
                distroName={distroName}
                targetDir={targetDir}
                setTargetDir={setTargetDir}
                deleteSource={deleteSource}
                setDeleteSource={setDeleteSource}
                error={error}
                onStart={handleStart}
              />
            )}

            {step === "running" && state && (
              <RunningStep
                state={state}
                onCancel={handleCancel}
              />
            )}

            {step === "result" && state && (
              <ResultStep
                state={state}
                onClose={handleClose}
                onRetry={reset}
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
}

// ============================================
// 步骤 1: 配置
// ============================================

function ConfigStep({
  distroName,
  targetDir,
  setTargetDir,
  deleteSource,
  setDeleteSource,
  error,
  onStart,
}: {
  distroName: string;
  targetDir: string;
  setTargetDir: (v: string) => void;
  deleteSource: boolean;
  setDeleteSource: (v: boolean) => void;
  error: string | null;
  onStart: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      <div className="text-xs text-muted-foreground leading-relaxed">
        <p>
          <>{t("migration.config.desc1Prefix")} <span className="text-foreground font-medium">{distroName}</span> {t("migration.config.desc1Suffix")}</>
        </p>
        <p className="mt-1">
          {t("migration.config.desc2")}
        </p>
      </div>

      {/* 安全提示 */}
      <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-lg bg-blue-500/10 border border-blue-500/20">
        <Shield className="w-4 h-4 text-blue-400 flex-shrink-0 mt-0.5" />
        <div className="text-xs text-blue-300/90 leading-relaxed">
          <p>{t("migration.config.safetyTitle")}</p>
          <ul className="mt-1 space-y-0.5 list-disc list-inside">
            <li>{t("migration.config.safety1")}</li>
            <li>{t("migration.config.safety2")}</li>
            <li>{t("migration.config.safety3")}</li>
          </ul>
        </div>
      </div>

      {/* 目标路径 */}
      <div>
        <label className="block text-xs font-medium text-foreground mb-1.5">
          {t("migration.config.targetDir")}
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <FolderOpen className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <input
              type="text"
              value={targetDir}
              onChange={(e) => setTargetDir(e.target.value)}
              placeholder="D:\WSL\Ubuntu"
              className="w-full h-9 pl-8 pr-3 rounded-md bg-secondary border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <button
            type="button"
            onClick={async () => {
              const path = await pickFolder(t("migration.config.selectTargetDir"));
              if (path) setTargetDir(path);
            }}
            className="flex-shrink-0 h-9 px-3 rounded-md bg-secondary border border-border text-xs text-foreground hover:bg-accent transition-colors"
          >
            {t("common.browse")}
          </button>
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {t("migration.config.targetHint")}
        </p>
      </div>

      {/* 清理临时导出包 */}
      <label className="flex items-start gap-3 cursor-pointer group">
        <div className="pt-0.5">
          <div
            onClick={() => setDeleteSource(!deleteSource)}
            className={cn(
              "relative w-9 h-5 rounded-full transition-colors",
              deleteSource ? "bg-primary" : "bg-secondary"
            )}
          >
            <div
              className={cn(
                "absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform shadow-sm",
                deleteSource ? "translate-x-[18px]" : "translate-x-[2px]"
              )}
            />
          </div>
        </div>
        <div>
          <div className="text-xs font-medium text-foreground group-hover:text-primary transition-colors">
            {t("migration.config.deleteTemp")}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {t("migration.config.deleteTempDesc")}
          </div>
        </div>
      </label>

      {/* 错误提示 */}
      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs">
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
          {error}
        </div>
      )}

      {/* 开始按钮 */}
      <button
        onClick={onStart}
        className="w-full h-9 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors"
      >
        {t("migration.config.startMigration")}
      </button>
    </div>
  );
}

// ============================================
// 步骤 2: 执行中
// ============================================

function RunningStep({
  state,
  onCancel,
}: {
  state: MigrationState;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const phaseConfig = getPhaseConfig(t);
  const [showRecoveryConfirm, setShowRecoveryConfirm] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const isTransferPhase = state.phase === "exporting" || state.phase === "importing";
  const isTerminal = ["done", "failed", "cancelled"].includes(state.phase);
  const canCancelNormally = ["preparing", "pre_checking", "shutting_down", "exporting"].includes(state.phase);
  const canCancelWithRecovery = state.phase === "unregistering" || state.phase === "importing";
  const showCancel = !isTerminal && state.phase !== "cleaning";

  const handleCancelClick = async () => {
    if (isCancelling) return;

    if (canCancelWithRecovery && !showRecoveryConfirm) {
      setShowRecoveryConfirm(true);
      return;
    }

    setIsCancelling(true);
    await onCancel();
  };

  return (
    <div className="space-y-4">
      {/* 阶段指示器 */}
      <PhaseStepper currentPhase={state.phase} />

      {/* 总进度条 */}
      <div>
        <div className="flex justify-between text-xs mb-1.5">
          <span className={phaseConfig[state.phase]?.color || "text-foreground"}>
            {state.message || phaseConfig[state.phase]?.label || state.phase}
          </span>
          <span className="text-muted-foreground">
            {state.percent.toFixed(1)}%
          </span>
        </div>
        <div className="h-2 rounded-full bg-secondary overflow-hidden">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300 ease-out"
            style={{ width: `${Math.max(state.percent, 1)}%` }}
          />
        </div>
      </div>

      {/* 官方导出 / 导入阶段的估算信息 */}
      {isTransferPhase && (
        <div className="grid grid-cols-3 gap-3">
          <StatCard
            label={t("migration.running.processed")}
            value={formatBytes(state.bytes_copied)}
            total={formatBytes(state.total_bytes)}
          />
          <StatCard
            label={t("migration.running.speed")}
            value={
              state.speed_bytes_per_sec > 0
                ? `${formatBytes(Math.round(state.speed_bytes_per_sec))}/s`
                : t("migration.running.calculating")
            }
          />
          <StatCard
            label={t("migration.running.eta")}
            value={
              state.eta_seconds > 0
                ? formatDuration(state.eta_seconds)
                : t("migration.running.calculating")
            }
          />
        </div>
      )}

      {/* 取消按钮 */}
      {showCancel && (
        <div className="space-y-2">
          {showRecoveryConfirm && canCancelWithRecovery && (
            <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
              <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-amber-200/90 leading-relaxed">
                <p className="font-medium text-amber-200">{t("migration.running.criticalPhaseTitle")}</p>
                <p className="mt-1">
                  {t("migration.running.criticalPhaseDesc")}
                </p>
              </div>
            </div>
          )}

          <div className="flex gap-2">
            {showRecoveryConfirm && canCancelWithRecovery && (
              <button
                onClick={() => setShowRecoveryConfirm(false)}
                disabled={isCancelling}
                className="flex-1 h-8 rounded-md bg-secondary text-secondary-foreground text-xs font-medium hover:bg-secondary/80 transition-colors disabled:opacity-50"
              >
                {t("migration.running.continueMigration")}
              </button>
            )}
            <button
              onClick={handleCancelClick}
              disabled={isCancelling || (!canCancelNormally && !canCancelWithRecovery)}
              className={cn(
                "h-8 rounded-md text-xs font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed",
                showRecoveryConfirm && canCancelWithRecovery
                  ? "flex-1 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : "w-full bg-secondary text-secondary-foreground hover:bg-secondary/80"
              )}
            >
              {isCancelling ? (
                <span className="inline-flex items-center justify-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {t("migration.running.cancelling")}
                </span>
              ) : canCancelWithRecovery ? (
                showRecoveryConfirm ? t("migration.running.confirmCancelRecover") : t("migration.running.cancelAndRecover")
              ) : (
                t("migration.running.cancel")
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================
// 步骤 3: 结果
// ============================================

function ResultStep({
  state,
  onClose,
  onRetry,
}: {
  state: MigrationState;
  onClose: () => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const isSuccess = state.phase === "done";
  const isCancelled = state.phase === "cancelled";

  return (
    <div className="space-y-4">
      {/* 结果图标 */}
      <div className="flex flex-col items-center py-4">
        {isSuccess ? (
          <CheckCircle2 className="w-12 h-12 text-green-400 mb-3" />
        ) : (
          <XCircle className="w-12 h-12 text-destructive mb-3" />
        )}
        <h3 className="text-base font-semibold text-foreground">
          {isSuccess ? t("migration.result.success") : isCancelled ? t("migration.result.cancelled") : t("migration.result.failed")}
        </h3>
        <p className="text-xs text-muted-foreground mt-1 text-center">
          {state.message}
        </p>
      </div>

      {/* 详细信息 */}
      {isSuccess && (
        <div className="space-y-2 px-3 py-2.5 rounded-lg bg-secondary/50">
          <InfoLine label={t("migration.result.method")} value={t("migration.result.methodValue")} />
          {!state.hash && (
            <InfoLine label={t("migration.result.verifyMethod")} value={t("migration.result.verifyValue")} />
          )}
          <InfoLine
            label={t("migration.result.dataTransferred")}
            value={formatBytes(state.bytes_copied)}
          />
          {state.speed_bytes_per_sec > 0 && (
            <InfoLine
              label={t("migration.result.avgSpeed")}
              value={`${formatBytes(Math.round(state.speed_bytes_per_sec))}/s`}
            />
          )}
        </div>
      )}

      {/* 失败详情 */}
      {!isSuccess && state.error && (
        <div className="px-3 py-2.5 rounded-lg bg-destructive/10 border border-destructive/20">
          <p className="text-xs text-destructive break-all">{state.error}</p>
        </div>
      )}

      {/* 操作按钮 */}
      <div className="flex items-center gap-2">
        {!isSuccess && state.phase !== "cancelled" && (
          <button
            onClick={onRetry}
            className="flex-1 h-9 rounded-md bg-secondary text-secondary-foreground text-xs font-medium hover:bg-secondary/80 transition-colors"
          >
            {t("common.retry")}
          </button>
        )}
        <button
          onClick={onClose}
          className={cn(
            "h-9 rounded-md text-xs font-medium transition-colors",
            isSuccess
              ? "flex-1 bg-primary text-primary-foreground hover:bg-primary/90"
              : "flex-1 bg-secondary text-secondary-foreground hover:bg-secondary/80"
          )}
        >
          {isSuccess ? t("common.finish") : t("common.close")}
        </button>
      </div>
    </div>
  );
}

// ============================================
// 子组件
// ============================================

/** 阶段步骤条 */
function PhaseStepper({ currentPhase }: { currentPhase: MigrationPhase }) {
  const { t } = useTranslation();
  const phaseConfig = getPhaseConfig(t);
  const currentIndex = activePhases.indexOf(currentPhase);
  const isTerminal = ["done", "failed", "cancelled"].includes(currentPhase);

  return (
    <div className="flex items-center gap-1 overflow-x-auto pb-1">
      {activePhases.map((phase, index) => {
        const config = phaseConfig[phase];
        const Icon = config.icon;
        const isActive = phase === currentPhase;
        const isPast = index < currentIndex || (isTerminal && currentPhase === "done");

        return (
          <div key={phase} className="flex items-center">
            <div
              className={cn(
                "flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium transition-all",
                isActive
                  ? "bg-primary/20 text-primary"
                  : isPast
                  ? "text-green-400/70"
                  : "text-muted-foreground/50"
              )}
            >
              {isActive ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Icon className="w-3 h-3" />
              )}
              <span className="hidden sm:inline">{config.label}</span>
            </div>
            {index < activePhases.length - 1 && (
              <div
                className={cn(
                  "w-3 h-px mx-0.5",
                  isPast ? "bg-green-400/50" : "bg-border"
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** 统计卡片 */
function StatCard({
  label,
  value,
  total,
}: {
  label: string;
  value: string;
  total?: string;
}) {
  return (
    <div className="px-3 py-2 rounded-lg bg-secondary/50">
      <div className="text-[10px] text-muted-foreground mb-0.5">{label}</div>
      <div className="text-xs font-semibold text-foreground">{value}</div>
      {total && (
        <div className="text-[10px] text-muted-foreground">/ {total}</div>
      )}
    </div>
  );
}

/** 信息行 */
function InfoLine({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={cn(
          "text-foreground truncate ml-2 max-w-[260px]",
          mono && "font-mono text-[11px]"
        )}
        title={value}
      >
        {value}
      </span>
    </div>
  );
}
