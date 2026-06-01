import { Activity, LayoutGrid, Network, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";

export type AppPage = "dashboard" | "network" | "health";

interface SidebarProps {
  currentPage: AppPage;
  onNavigate: (page: AppPage) => void;
  onOpenSettings?: () => void;
}

const navItemKeys: Array<{
  key: AppPage;
  labelKey: string;
  descKey: string;
  icon: typeof LayoutGrid;
}> = [
  {
    key: "dashboard",
    labelKey: "sidebar.distros",
    descKey: "sidebar.distrosDesc",
    icon: LayoutGrid,
  },
  {
    key: "network",
    labelKey: "sidebar.network",
    descKey: "sidebar.networkDesc",
    icon: Network,
  },
  {
    key: "health",
    labelKey: "sidebar.health",
    descKey: "sidebar.healthDesc",
    icon: Activity,
  },
];

export function Sidebar({ currentPage, onNavigate, onOpenSettings }: SidebarProps) {
  const { t } = useTranslation();

  return (
    <aside className="w-48 flex-shrink-0 border-r border-border bg-background/70 p-3 flex flex-col">
      <div className="space-y-1">
        {navItemKeys.map((item) => {
          const Icon = item.icon;
          const active = currentPage === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onNavigate(item.key)}
              className={cn(
                "w-full group flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all",
                active
                  ? "bg-primary text-primary-foreground shadow-sm shadow-primary/20"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              )}
            >
              <div
                className={cn(
                  "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors",
                  active ? "bg-white/15" : "bg-secondary group-hover:bg-background/60"
                )}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold leading-tight">{t(item.labelKey)}</div>
                <div
                  className={cn(
                    "text-[10px] leading-tight mt-0.5 truncate",
                    active ? "text-primary-foreground/75" : "text-muted-foreground"
                  )}
                >
                  {t(item.descKey)}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-auto pt-3 border-t border-border">
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
        >
          <Settings className="w-3.5 h-3.5" />
          {t("sidebar.settings")}
        </button>
      </div>
    </aside>
  );
}
