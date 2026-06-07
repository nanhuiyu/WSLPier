import { useEffect, useState, useCallback } from "react";
import { useSettingsStore } from "@/stores/settings";
import { useDistroStore } from "@/stores/distro";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { windowClose } from "@/lib/tauri";
import { TitleBar } from "@/components/TitleBar";
import { Sidebar, type AppPage } from "@/components/Sidebar";
import { Dashboard } from "@/pages/Dashboard";
import { NetworkPage } from "@/pages/Network";
import { HealthPage } from "@/pages/Health";
import { Settings } from "@/pages/Settings";

const appWindow = getCurrentWindow();

function App() {
  const { theme, setTheme, minimizeToTray, autoStartWsl } = useSettingsStore();
  const triggerRefresh = useDistroStore((s) => s.triggerRefresh);
  const setManualRefreshing = useDistroStore((s) => s.setManualRefreshing);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState<AppPage>("dashboard");

  const navigateTo = useCallback(
    (page: AppPage) => {
      if (page === "dashboard" && currentPage !== "dashboard") {
        setManualRefreshing(true);
        triggerRefresh();
      }
      setCurrentPage(page);
    },
    [currentPage, setManualRefreshing, triggerRefresh]
  );

  useEffect(() => {
    setTheme(theme);

    // 首次运行自动跳转健康检查
    const firstRunKey = "wsl-pier-first-run-done";
    if (!localStorage.getItem(firstRunKey)) {
      localStorage.setItem(firstRunKey, "1");
      setCurrentPage("health");
    }

    // 自动恢复上次运行的发行版
    if (autoStartWsl) {
      const prevRunning = localStorage.getItem("wsl-pier-last-running");
      if (prevRunning) {
        try {
          const names: string[] = JSON.parse(prevRunning);
          names.forEach((name) => {
            import("@/lib/tauri").then(({ startDistro }) =>
              startDistro(name).catch(() => {})
            );
          });
        } catch {}
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 原生关闭（Alt+F4、任务栏右键关闭）仍按设置处理
  useEffect(() => {
    const unlisten = appWindow.onCloseRequested(async (event) => {
      if (minimizeToTray) {
        event.preventDefault();
        await appWindow.hide();
      }
    });
    return () => { unlisten.then(fn => fn()); };
  }, [minimizeToTray]);

  const handleClose = useCallback(async () => {
    try {
      await windowClose(minimizeToTray);
    } catch (error) {
      console.error("关闭窗口失败", error);
    }
  }, [minimizeToTray]);

  return (
    <div className="flex flex-col h-screen bg-background text-foreground">
      <TitleBar onClose={handleClose} />
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <Sidebar
          currentPage={currentPage}
          onNavigate={navigateTo}
          onOpenSettings={() => setSettingsOpen(true)}
        />
        <main className="flex-1 overflow-hidden">
          {currentPage === "dashboard" && <Dashboard />}
          {currentPage === "network" && <NetworkPage />}
          {currentPage === "health" && <HealthPage />}
        </main>
      </div>
      <Settings
        open={settingsOpen}
        onClose={() => {
          setSettingsOpen(false);
          setManualRefreshing(true);
          triggerRefresh();
        }}
      />
    </div>
  );
}


export default App;
