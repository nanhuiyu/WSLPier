import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { getHealthCheck, type HealthCheckResult, type HealthItem } from "@/lib/tauri";
import { Activity, AlertTriangle, CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";

export function HealthPage() {
  const { t } = useTranslation();
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runHealthCheck = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getHealthCheck();
      setHealth(result);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-semibold text-foreground">{t("health.title")}</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t("health.subtitle")}
            </p>
          </div>
          <button
            onClick={runHealthCheck}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin-slow" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {loading ? t("health.checking") : t("health.runCheck")}
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs">
            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
            {error}
          </div>
        )}

        {!health && !loading && (
          <div className="rounded-xl border bg-card p-8 text-center">
            <Activity className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <h2 className="text-sm font-semibold text-foreground mb-1">{t("health.notRun")}</h2>
            <p className="text-xs text-muted-foreground">{t("health.notRunHint")}</p>
          </div>
        )}

        {health && (
          <div className="space-y-2">
            {health.items.map((item, i) => (
              <HealthItemRow key={i} item={item} />
            ))}
            {health.all_ok && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-green-500/10 border border-green-500/20">
                <CheckCircle2 className="w-4 h-4 text-green-400 flex-shrink-0" />
                <span className="text-xs text-green-300">{t("health.allPassed")}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function HealthItemRow({ item }: { item: HealthItem }) {
  const { t } = useTranslation();

  const iconMap = {
    ok: <CheckCircle2 className="w-4 h-4 text-green-400 flex-shrink-0" />,
    warning: <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />,
    error: <XCircle className="w-4 h-4 text-destructive flex-shrink-0" />,
  };

  return (
    <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-card border">
      {iconMap[item.status]}
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-foreground">{item.name}</div>
        <div className="text-xs text-muted-foreground leading-relaxed break-words whitespace-pre-wrap mt-0.5">
          {item.message || t("health.noDetails")}
        </div>
      </div>
    </div>
  );
}
