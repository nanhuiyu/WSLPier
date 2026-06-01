import { Plus, Download, AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";

interface EmptyStateProps {
  wslAvailable?: boolean;
  onInstallWsl?: () => void;
  onImportDistro?: () => void;
}

export function EmptyState({ wslAvailable = true, onInstallWsl, onImportDistro }: EmptyStateProps) {
  const { t } = useTranslation();

  if (!wslAvailable) {
    return (
      <div className="flex flex-col items-center justify-center h-full px-8 animate-fade-in">
        <div className="w-16 h-16 rounded-full bg-amber-500/10 flex items-center justify-center mb-6">
          <AlertTriangle className="w-8 h-8 text-amber-400" />
        </div>
        <h2 className="text-xl font-semibold text-foreground mb-2">
          {t("emptyState.noWslTitle")}
        </h2>
        <p className="text-sm text-muted-foreground text-center max-w-md mb-8 leading-relaxed">
          {t("emptyState.noWslDesc")}
        </p>
        <button
          onClick={onInstallWsl}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition-colors"
        >
          <Plus className="w-4 h-4" />
          {t("emptyState.installDistro")}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center h-full px-8 animate-fade-in">
      <div className="text-6xl mb-6">🐧</div>
      <h2 className="text-xl font-semibold text-foreground mb-2">
        {t("emptyState.title")}
      </h2>
      <p className="text-sm text-muted-foreground text-center max-w-md mb-8 leading-relaxed">
        {t("emptyState.description")}
      </p>
      <div className="flex items-center gap-3">
        <button
          onClick={onInstallWsl}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition-colors"
        >
          <Plus className="w-4 h-4" />
          {t("emptyState.installDistro")}
        </button>
        <button
          onClick={onImportDistro}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-secondary text-secondary-foreground font-medium text-sm hover:bg-secondary/80 transition-colors"
        >
          <Download className="w-4 h-4" />
          {t("emptyState.importBackup")}
        </button>
      </div>
    </div>
  );
}
