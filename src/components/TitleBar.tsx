import { useState } from "react";
import { Minus, X, Maximize2, Minimize2 } from "lucide-react";
import { windowMinimize, windowToggleMaximize } from "@/lib/tauri";
import { useTranslation } from "react-i18next";

interface TitleBarProps {
  onClose?: () => void;
}

export function TitleBar({ onClose }: TitleBarProps) {
  const [isMaximized, setIsMaximized] = useState(false);
  const { t } = useTranslation();

  const handleMinimize = async () => {
    try {
      await windowMinimize();
    } catch (error) {
      console.error(t("dashboard.closeWindowFailed"), error);
    }
  };

  const handleToggleMaximize = async () => {
    try {
      const maximized = await windowToggleMaximize();
      setIsMaximized(maximized);
    } catch (error) {
      console.error("切换最大化失败", error);
    }
  };

  return (
    <div className="flex items-center h-9 bg-background/80 backdrop-blur-sm border-b border-border select-none flex-shrink-0">
      <div data-tauri-drag-region className="flex-1 h-full flex items-center gap-2 px-3">
        <img src="/app-icon.png" alt="WSL Pier" className="w-5 h-5 rounded-sm pointer-events-none" />
        <span className="text-xs font-semibold text-foreground/80 tracking-wide pointer-events-none">
          WSL Pier
        </span>
      </div>

      <div className="flex items-center h-full">
        <button
          type="button"
          onClick={handleMinimize}
          className="inline-flex items-center justify-center w-9 h-full text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
          title={t("titlebar.minimize")}
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleToggleMaximize}
          className="inline-flex items-center justify-center w-9 h-full text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
          title={isMaximized ? t("titlebar.restore") : t("titlebar.maximize")}
        >
          {isMaximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center justify-center w-9 h-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
          title={t("titlebar.close")}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
