import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  exportDistro,
  importDistroFromTar,
  unregisterDistro,
  cloneDistro,
  pickSaveFile,
  pickOpenFile,
  pickFolder,
  sendNotification,
  onCloneProgress,
  onExportProgress,
  onImportProgress,
  type CloneProgressEvent,
  type ExportProgressEvent,
  type ImportProgressEvent,
} from "@/lib/tauri";
import { X, Download, Upload, Copy, FolderOpen, Loader2, CheckCircle2, XCircle, Trash2, AlertTriangle } from "lucide-react";

// ============================================
// 导出对话框
// ============================================

interface ExportDialogProps {
  open: boolean;
  distroName: string;
  onClose: () => void;
}

const initialExportProgress: ExportProgressEvent = {
  phase: "preparing",
  percent: 0,
  message: "等待开始...",
  error: null,
};

export function ExportDialog({ open, distroName, onClose }: ExportDialogProps) {
  const { t } = useTranslation();
  const [outputPath, setOutputPath] = useState("");
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgressEvent>(initialExportProgress);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    return onExportProgress((event) => {
      setProgress(event);
      if (event.phase === "failed" && event.error) {
        setResult({ ok: false, msg: event.error });
        setExporting(false);
      }
    });
  }, [open]);

  if (!open) return null;

  const handleExport = async () => {
    if (!outputPath.trim()) return;
    setExporting(true);
    setResult(null);
    setProgress({ ...initialExportProgress, message: t("dialogs.export.preparing") });
    try {
      const msg = await exportDistro(distroName, outputPath.trim());
      setProgress({ phase: "done", percent: 100, message: msg, error: null });
      setResult({ ok: true, msg });
      sendNotification(t("dialogs.export.notifyTitle"), t("dialogs.export.notifyBody", { name: distroName, path: outputPath.trim() })).catch(() => {});
    } catch (err) {
      setResult({ ok: false, msg: String(err) });
    } finally {
      setExporting(false);
    }
  };

  const handleClose = () => {
    if (exporting) return;
    setResult(null);
    setOutputPath("");
    setProgress(initialExportProgress);
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-fade-in" onClick={handleClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-md mx-4 rounded-xl border bg-card shadow-2xl animate-fade-in">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
            <div className="flex items-center gap-2">
              <Download className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">{t("dialogs.export.title", { name: distroName })}</h2>
            </div>
            {!exporting && (
              <button onClick={handleClose} className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="px-5 py-4 space-y-4">
            {!result ? (
              <>
                <p className="text-xs text-muted-foreground">
                  {t("dialogs.export.desc")}
                </p>

                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">{t("dialogs.export.savePath")}</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <FolderOpen className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                      <input
                        type="text"
                        value={outputPath}
                        onChange={(e) => setOutputPath(e.target.value)}
                        placeholder={`D:\\Backup\\${distroName}.tar`}
                        className="w-full h-9 pl-8 pr-3 rounded-md bg-secondary border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const path = await pickSaveFile(
                          t("dialogs.export.pickSaveTitle"),
                          `${distroName}.tar`,
                          [{ name: t("common.tarFile"), extensions: ["tar"] }]
                        );
                        if (path) setOutputPath(path);
                      }}
                      className="flex-shrink-0 h-9 px-3 rounded-md bg-secondary border border-border text-xs text-foreground hover:bg-accent transition-colors"
                    >
                      {t("common.browse")}
                    </button>
                  </div>
                </div>

                {exporting && (
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-primary">{progress.message}</span>
                      <span className="text-muted-foreground">{progress.percent.toFixed(0)}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-secondary overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-500"
                        style={{ width: `${Math.max(progress.percent, 3)}%` }}
                      />
                    </div>
                  </div>
                )}

                <button
                  onClick={handleExport}
                  disabled={!outputPath.trim() || exporting}
                  className="w-full h-9 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {exporting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {exporting ? t("dialogs.export.exporting") : t("dialogs.export.startExport")}
                </button>
              </>
            ) : (
              <>
                <div className="flex flex-col items-center py-4">
                  {result.ok ? <CheckCircle2 className="w-10 h-10 text-green-400 mb-3" /> : <XCircle className="w-10 h-10 text-destructive mb-3" />}
                  <p className="text-xs text-muted-foreground text-center break-all">{result.msg}</p>
                </div>
                <button onClick={handleClose} className="w-full h-9 rounded-md bg-secondary text-secondary-foreground text-xs font-medium hover:bg-secondary/80 transition-colors">
                  {t("common.close")}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

// ============================================
// 导入对话框
// ============================================

interface ImportDialogProps {
  open: boolean;
  onClose: () => void;
  onDone?: () => void;
}

const initialImportProgress: ImportProgressEvent = {
  phase: "preparing",
  percent: 0,
  message: "等待开始...",
  error: null,
};

export function ImportDialog({ open, onClose, onDone }: ImportDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [tarPath, setTarPath] = useState("");
  const [installPath, setInstallPath] = useState("");
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<ImportProgressEvent>(initialImportProgress);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    return onImportProgress((event) => {
      setProgress(event);
      if (event.phase === "failed" && event.error) {
        setResult({ ok: false, msg: event.error });
        setImporting(false);
      }
    });
  }, [open]);

  if (!open) return null;

  const handleImport = async () => {
    if (!name.trim() || !tarPath.trim() || !installPath.trim()) return;
    setImporting(true);
    setResult(null);
    setProgress({ ...initialImportProgress, message: t("dialogs.import.preparing") });
    try {
      const msg = await importDistroFromTar(name.trim(), installPath.trim(), tarPath.trim());
      setProgress({ phase: "done", percent: 100, message: msg, error: null });
      setResult({ ok: true, msg });
      sendNotification(t("dialogs.import.notifyTitle"), t("dialogs.import.notifyBody", { name: name.trim() })).catch(() => {});
      onDone?.();
    } catch (err) {
      const msg = String(err);
      setProgress({ phase: "failed", percent: progress.percent, message: msg, error: msg });
      setResult({ ok: false, msg });
    } finally {
      setImporting(false);
    }
  };

  const handleClose = () => {
    if (importing) return;
    setName("");
    setTarPath("");
    setInstallPath("");
    setProgress(initialImportProgress);
    setResult(null);
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-fade-in" onClick={handleClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-md mx-4 rounded-xl border bg-card shadow-2xl animate-fade-in">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
            <div className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">{t("dialogs.import.title")}</h2>
            </div>
            {!importing && (
              <button onClick={handleClose} className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="px-5 py-4 space-y-4">
            {!result ? (
              <>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("dialogs.import.desc")}
                </p>

                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">{t("dialogs.import.distroName")}</label>
                  <input
                    type="text"
                    value={name}
                    disabled={importing}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t("dialogs.import.namePlaceholder")}
                    className="w-full h-9 px-3 rounded-md bg-secondary border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">{t("dialogs.import.tarFile")}</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <FolderOpen className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                      <input
                        type="text"
                        value={tarPath}
                        disabled={importing}
                        onChange={(e) => setTarPath(e.target.value)}
                        placeholder="D:\\Backup\\Ubuntu.tar"
                        className="w-full h-9 pl-8 pr-3 rounded-md bg-secondary border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={importing}
                      onClick={async () => {
                        const path = await pickOpenFile(t("dialogs.import.selectTar"), [
                          { name: t("common.tarFile"), extensions: ["tar"] },
                        ]);
                        if (path) setTarPath(path);
                      }}
                      className="flex-shrink-0 h-9 px-3 rounded-md bg-secondary border border-border text-xs text-foreground hover:bg-accent transition-colors disabled:opacity-60"
                    >
                      {t("common.browse")}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">{t("dialogs.import.installDir")}</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <FolderOpen className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                      <input
                        type="text"
                        value={installPath}
                        disabled={importing}
                        onChange={(e) => setInstallPath(e.target.value)}
                        placeholder="D:\\WSL\\Ubuntu-Imported"
                        className="w-full h-9 pl-8 pr-3 rounded-md bg-secondary border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={importing}
                      onClick={async () => {
                        const path = await pickFolder(t("dialogs.import.selectDir"));
                        if (path) setInstallPath(path);
                      }}
                      className="flex-shrink-0 h-9 px-3 rounded-md bg-secondary border border-border text-xs text-foreground hover:bg-accent transition-colors disabled:opacity-60"
                    >
                      {t("common.browse")}
                    </button>
                  </div>
                </div>

                {importing && (
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-primary">{progress.message}</span>
                      <span className="text-muted-foreground">{progress.percent.toFixed(0)}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-secondary overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-500"
                        style={{ width: `${Math.max(progress.percent, 3)}%` }}
                      />
                    </div>
                  </div>
                )}

                <button
                  onClick={handleImport}
                  disabled={!name.trim() || !tarPath.trim() || !installPath.trim() || importing}
                  className="w-full h-9 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {importing ? t("dialogs.import.importing") : t("dialogs.import.startImport")}
                </button>
              </>
            ) : (
              <>
                <div className="flex flex-col items-center py-4">
                  {result.ok ? <CheckCircle2 className="w-10 h-10 text-green-400 mb-3" /> : <XCircle className="w-10 h-10 text-destructive mb-3" />}
                  <p className="text-xs text-muted-foreground text-center break-all">{result.msg}</p>
                </div>
                <button onClick={handleClose} className="w-full h-9 rounded-md bg-secondary text-secondary-foreground text-xs font-medium hover:bg-secondary/80 transition-colors">
                  {t("common.close")}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

// ============================================
// 克隆对话框
// ============================================

interface CloneDialogProps {
  open: boolean;
  distroName: string;
  onClose: () => void;
}

const initialCloneProgress: CloneProgressEvent = {
  phase: "preparing",
  percent: 0,
  message: "等待开始...",
  error: null,
};

export function CloneDialog({ open, distroName, onClose }: CloneDialogProps) {
  const { t } = useTranslation();
  const [newName, setNewName] = useState(`${distroName}-clone`);
  const [targetParentDir, setTargetParentDir] = useState("");
  const [cloning, setCloning] = useState(false);
  const [progress, setProgress] = useState<CloneProgressEvent>(initialCloneProgress);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    return onCloneProgress((event) => {
      setProgress(event);
      if (event.phase === "failed" && event.error) {
        setResult({ ok: false, msg: event.error });
        setCloning(false);
      }
    });
  }, [open]);

  if (!open) return null;

  const finalInstallPath = targetParentDir && newName.trim()
    ? `${targetParentDir.replace(/[\\/]$/, "")}\\${newName.trim()}`
    : "";

  const handleClone = async () => {
    if (!newName.trim() || !targetParentDir.trim()) return;
    setCloning(true);
    setResult(null);
    setProgress({ ...initialCloneProgress, message: t("dialogs.clone.preparing") });
    try {
      const msg = await cloneDistro(distroName, newName.trim(), targetParentDir.trim());
      setProgress({ phase: "done", percent: 100, message: msg, error: null });
      setResult({ ok: true, msg });
      sendNotification(t("dialogs.clone.notifyTitle"), msg).catch(() => {});
    } catch (err) {
      const msg = String(err);
      setProgress({ phase: "failed", percent: progress.percent, message: msg, error: msg });
      setResult({ ok: false, msg });
    } finally {
      setCloning(false);
    }
  };

  const handleClose = () => {
    if (cloning) return;
    setResult(null);
    setNewName(`${distroName}-clone`);
    setTargetParentDir("");
    setProgress(initialCloneProgress);
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-fade-in" onClick={handleClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-md mx-4 rounded-xl border bg-card shadow-2xl animate-fade-in">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
            <div className="flex items-center gap-2">
              <Copy className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">{t("dialogs.clone.title", { name: distroName })}</h2>
            </div>
            {!cloning && (
              <button onClick={handleClose} className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="px-5 py-4 space-y-4">
            {!result ? (
              <>
                <p className="text-xs text-muted-foreground">
                  {t("dialogs.clone.desc", { name: distroName })}
                </p>

                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">{t("dialogs.clone.newName")}</label>
                  <input
                    type="text"
                    value={newName}
                    disabled={cloning}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={`${distroName}-clone`}
                    className="w-full h-9 px-3 rounded-md bg-secondary border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">{t("dialogs.clone.targetParentDir")}</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <FolderOpen className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                      <input
                        type="text"
                        value={targetParentDir}
                        disabled={cloning}
                        onChange={(e) => setTargetParentDir(e.target.value)}
                        placeholder="D:\\WSL"
                        className="w-full h-9 pl-8 pr-3 rounded-md bg-secondary border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={cloning}
                      onClick={async () => {
                        const path = await pickFolder(t("dialogs.clone.selectDir"));
                        if (path) setTargetParentDir(path);
                      }}
                      className="flex-shrink-0 h-9 px-3 rounded-md bg-secondary border border-border text-xs text-foreground hover:bg-accent transition-colors disabled:opacity-60"
                    >
                      {t("common.browse")}
                    </button>
                  </div>
                  {finalInstallPath && (
                    <p className="mt-1 text-[11px] text-muted-foreground break-all">
                      {t("dialogs.clone.finalLocation", { path: finalInstallPath })}
                    </p>
                  )}
                </div>

                {cloning && (
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-primary">{progress.message}</span>
                      <span className="text-muted-foreground">{progress.percent.toFixed(0)}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-secondary overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-500"
                        style={{ width: `${Math.max(progress.percent, 3)}%` }}
                      />
                    </div>
                  </div>
                )}

                <button
                  onClick={handleClone}
                  disabled={!newName.trim() || !targetParentDir.trim() || cloning}
                  className="w-full h-9 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {cloning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {cloning ? t("dialogs.clone.cloning") : t("dialogs.clone.startClone")}
                </button>
              </>
            ) : (
              <>
                <div className="flex flex-col items-center py-4">
                  {result.ok ? <CheckCircle2 className="w-10 h-10 text-green-400 mb-3" /> : <XCircle className="w-10 h-10 text-destructive mb-3" />}
                  <p className="text-xs text-muted-foreground text-center break-all">{result.msg}</p>
                </div>
                <button onClick={handleClose} className="w-full h-9 rounded-md bg-secondary text-secondary-foreground text-xs font-medium hover:bg-secondary/80 transition-colors">
                  {t("common.close")}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

// ============================================
// 注销对话框
// ============================================

interface UnregisterDialogProps {
  open: boolean;
  distroName: string;
  onClose: () => void;
  onDone?: () => void;
}

export function UnregisterDialog({ open, distroName, onClose, onDone }: UnregisterDialogProps) {
  const { t } = useTranslation();
  const [confirmText, setConfirmText] = useState("");
  const [objectConfirmed, setObjectConfirmed] = useState(false);
  const [unregistering, setUnregistering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState(t("dialogs.unregister.waitConfirm"));
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

  if (!open) return null;

  const confirmed = objectConfirmed && confirmText.trim() === t("dialogs.unregister.typeConfirmPlaceholder");

  const handleUnregister = async () => {
    if (!confirmed) return;
    setUnregistering(true);
    setResult(null);
    setProgress(10);
    setMessage(t("dialogs.unregister.preparing"));

    try {
      await new Promise((resolve) => setTimeout(resolve, 250));
      setProgress(35);
      setMessage(t("dialogs.unregister.unregisteringProgress", { name: distroName }));
      const msg = await unregisterDistro(distroName);
      setProgress(100);
      setMessage(t("dialogs.unregister.done"));
      setResult({ ok: true, msg });
      onDone?.();
    } catch (err) {
      const msg = String(err);
      setResult({ ok: false, msg });
      setMessage(msg);
    } finally {
      setUnregistering(false);
    }
  };

  const handleClose = () => {
    if (unregistering) return;
    setConfirmText("");
    setObjectConfirmed(false);
    setProgress(0);
    setMessage(t("dialogs.unregister.waitConfirm"));
    setResult(null);
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-fade-in" onClick={handleClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-md mx-4 rounded-xl border bg-card shadow-2xl animate-fade-in">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
            <div className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-destructive" />
              <h2 className="text-sm font-semibold text-foreground">{t("dialogs.unregister.title", { name: distroName })}</h2>
            </div>
            {!unregistering && (
              <button onClick={handleClose} className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="px-5 py-4 space-y-4">
            {!result ? (
              <>
                <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-lg bg-destructive/10 border border-destructive/20">
                  <AlertTriangle className="w-4 h-4 text-destructive flex-shrink-0 mt-0.5" />
                  <div className="text-xs text-destructive/90 leading-relaxed">
                    <p className="font-medium">{t("dialogs.unregister.dangerTitle")}</p>
                    <p className="mt-1">
                      {t("dialogs.unregister.dangerDesc")}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    {t("dialogs.unregister.confirmDistro")}
                    <span className="ml-1 font-semibold text-foreground">{distroName}</span>
                  </p>
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={objectConfirmed}
                      disabled={unregistering}
                      onChange={(e) => setObjectConfirmed(e.target.checked)}
                      className="accent-destructive"
                    />
                    {t("dialogs.unregister.checkboxLabel", { name: distroName })}
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">
                    {t("dialogs.unregister.typeConfirm")}
                  </label>
                  <input
                    type="text"
                    value={confirmText}
                    disabled={unregistering}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder={t("dialogs.unregister.typeConfirmPlaceholder")}
                    className="w-full h-9 px-3 rounded-md bg-secondary border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
                  />
                </div>

                {unregistering && (
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-destructive">{message}</span>
                      <span className="text-muted-foreground">{progress.toFixed(0)}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-secondary overflow-hidden">
                      <div
                        className="h-full rounded-full bg-destructive transition-all duration-500"
                        style={{ width: `${Math.max(progress, 3)}%` }}
                      />
                    </div>
                  </div>
                )}

                <button
                  onClick={handleUnregister}
                  disabled={!confirmed || unregistering}
                  className="w-full h-9 rounded-md bg-destructive text-destructive-foreground text-xs font-medium hover:bg-destructive/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {unregistering && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {unregistering ? t("dialogs.unregister.unregistering") : t("dialogs.unregister.startUnregister")}
                </button>
              </>
            ) : (
              <>
                <div className="flex flex-col items-center py-4">
                  {result.ok ? <CheckCircle2 className="w-10 h-10 text-green-400 mb-3" /> : <XCircle className="w-10 h-10 text-destructive mb-3" />}
                  <p className="text-xs text-muted-foreground text-center break-all">{result.msg}</p>
                </div>
                <button onClick={handleClose} className="w-full h-9 rounded-md bg-secondary text-secondary-foreground text-xs font-medium hover:bg-secondary/80 transition-colors">
                  {t("common.close")}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
