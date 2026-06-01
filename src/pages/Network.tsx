import { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  getAllPorts,
  getPortproxyRules,
  getSystemProxy,
  syncProxyToDistro,
  addPortproxy,
  deletePortproxy,
  isElevated,
  sendNotification,
  type DistroPortSummary,
  type PortProxyRule,
  type ProxyConfig,
} from "@/lib/tauri";
import { cn } from "@/lib/utils";
import {
  Network as NetworkIcon,
  Globe,
  RefreshCw,
  Plus,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Wifi,
  Shield,
} from "lucide-react";

type TabKey = "ports" | "proxy" | "rules";

export function NetworkPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<TabKey>("ports");
  const tabs: { key: TabKey; label: string; icon: typeof NetworkIcon }[] = [
    { key: "ports", label: t("network.tabPorts"), icon: Wifi },
    { key: "proxy", label: t("network.tabProxy"), icon: Globe },
    { key: "rules", label: t("network.tabRules"), icon: ArrowRight },
  ];

  return (
    <div className="flex flex-col h-full">
      {/* 顶部标签栏 */}
      <div className="flex items-center gap-1 px-6 py-2 border-b border-border bg-background/50">
        <NetworkIcon className="w-4 h-4 text-muted-foreground mr-2" />
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors",
                activeTab === tab.key
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground hover:bg-secondary"
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 内容 */}
      <div className="flex-1 overflow-y-auto p-6">
        {activeTab === "ports" && <PortsTab />}
        {activeTab === "proxy" && <ProxyTab />}
        {activeTab === "rules" && <RulesTab />}
      </div>
    </div>
  );
}

// ============================================
// 监听端口标签页
// ============================================

function PortsTab() {
  const { t } = useTranslation();
  const [summaries, setSummaries] = useState<DistroPortSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAllPorts();
      setSummaries(data);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const totalPorts = summaries.reduce((sum, s) => sum + s.ports.length, 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            {t("network.ports.title")}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t("network.ports.count", { count: totalPorts })}
          </p>
        </div>
        <button
          onClick={refresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          {t("common.refresh")}
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs">
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
          {error}
        </div>
      )}

      {summaries.length === 0 && !loading && (
        <div className="text-center py-12 text-muted-foreground text-xs">
          {error ? t("network.ports.fetchFailed") : t("network.ports.noDistro")}
        </div>
      )}

      {summaries.map((summary) => (
        <div
          key={summary.distro_name}
          className="rounded-xl border bg-card p-4"
        >
          <div className="flex items-center gap-2 mb-3">
            <div className="w-2 h-2 rounded-full bg-status-running animate-pulse-dot" />
            <span className="text-sm font-semibold text-foreground">
              {summary.distro_name}
            </span>
            <span className="text-[10px] text-muted-foreground">
              {t("network.ports.portCount", { count: summary.ports.length })}
            </span>
          </div>

          {summary.ports.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("network.ports.noPorts")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="text-left py-1.5 pr-4 font-medium">{t("network.ports.protocol")}</th>
                    <th className="text-left py-1.5 pr-4 font-medium">{t("network.ports.address")}</th>
                    <th className="text-left py-1.5 pr-4 font-medium">{t("network.ports.port")}</th>
                    <th className="text-left py-1.5 font-medium">{t("network.ports.process")}</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.ports.map((port, i) => (
                    <tr
                      key={i}
                      className="border-b border-border/50 last:border-0"
                    >
                      <td className="py-1.5 pr-4 text-foreground">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-secondary text-[10px] font-mono">
                          {port.protocol}
                        </span>
                      </td>
                      <td className="py-1.5 pr-4 font-mono text-muted-foreground">
                        {port.local_address}
                      </td>
                      <td className="py-1.5 pr-4 font-mono font-semibold text-foreground">
                        {port.port}
                      </td>
                      <td className="py-1.5 text-muted-foreground">
                        {port.process_name || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ============================================
// 代理同步标签页
// ============================================

function ProxyTab() {
  const { t } = useTranslation();
  const [proxy, setProxy] = useState<ProxyConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  const loadProxy = useCallback(async () => {
    setLoading(true);
    try {
      const config = await getSystemProxy();
      setProxy(config);
    } catch (err) {
      console.error("获取代理设置失败:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProxy();
  }, [loadProxy]);

  const handleSync = async (distroName: string) => {
    if (!proxy) return;
    setSyncing(distroName);
    setResult(null);
    try {
      const msg = await syncProxyToDistro(distroName, proxy);
      setResult(msg);
      sendNotification(t("network.proxy.syncComplete"), msg).catch(() => {});
    } catch (err) {
      setResult(t("network.proxy.syncFailed", { error: String(err) }));
    } finally {
      setSyncing(null);
    }
  };

  const hasProxy =
    proxy && (proxy.http_proxy || proxy.https_proxy || proxy.all_proxy);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            {t("network.proxy.title")}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t("network.proxy.subtitle")}
          </p>
        </div>
        <button
          onClick={loadProxy}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          {t("common.refresh")}
        </button>
      </div>

      {/* Windows 代理状态 */}
      <div className="rounded-xl border bg-card p-4">
        <div className="flex items-center gap-2 mb-3">
          <Globe className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">
            {t("network.proxy.windowsProxy")}
          </span>
        </div>

        {proxy && (
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground w-24">{t("network.proxy.httpProxy")}</span>
              <span className={cn("font-mono", proxy.http_proxy ? "text-foreground" : "text-muted-foreground")}>
                {proxy.http_proxy || t("common.notSet")}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground w-24">{t("network.proxy.httpsProxy")}</span>
              <span className={cn("font-mono", proxy.https_proxy ? "text-foreground" : "text-muted-foreground")}>
                {proxy.https_proxy || t("common.notSet")}
              </span>
            </div>
          </div>
        )}

        {!hasProxy && proxy && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 mt-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
            <span className="text-xs text-amber-300">
              {t("network.proxy.noProxyWarning")}
            </span>
          </div>
        )}
      </div>

      {/* 同步到发行版 */}
      {hasProxy && (
        <SyncTargetList syncing={syncing} onSync={handleSync} />
      )}

      {result && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-secondary/50 text-xs text-foreground">
          <CheckCircle2 className="w-3.5 h-3.5 text-green-400 flex-shrink-0" />
          {result}
        </div>
      )}
    </div>
  );
}

function SyncTargetList({
  syncing,
  onSync,
}: {
  syncing: string | null;
  onSync: (name: string) => void;
}) {
  const { t } = useTranslation();
  const [distros, setDistros] = useState<string[]>([]);

  useEffect(() => {
    import("@/lib/tauri").then(({ getDistros }) => {
      getDistros()
        .then((list) => {
          setDistros(
            list.filter((d) => d.status === "running").map((d) => d.name)
          );
        })
        .catch(() => {});
    });
  }, []);

  if (distros.length === 0) {
    return (
      <div className="text-xs text-muted-foreground py-4 text-center">
        {t("network.proxy.noRunningDistro")}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <h4 className="text-xs font-medium text-muted-foreground">
        {t("network.proxy.selectDistro")}
      </h4>
      {distros.map((name) => (
        <div
          key={name}
          className="flex items-center justify-between px-3 py-2 rounded-lg bg-card border"
        >
          <span className="text-xs font-medium text-foreground">{name}</span>
          <button
            onClick={() => onSync(name)}
            disabled={syncing !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            {syncing === name ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                {t("network.proxy.syncing")}
              </>
            ) : (
              <>
                <Shield className="w-3 h-3" />
                {t("network.proxy.syncProxy")}
              </>
            )}
          </button>
        </div>
      ))}
    </div>
  );
}

// ============================================
// 端口转发标签页
// ============================================

function RulesTab() {
  const { t } = useTranslation();
  const [rules, setRules] = useState<PortProxyRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [listenPort, setListenPort] = useState("");
  const [connectAddr, setConnectAddr] = useState("127.0.0.1");
  const [connectPort, setConnectPort] = useState("");
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [admin, setAdmin] = useState<boolean | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      const elevated = await isElevated();
      setAdmin(elevated);
      const data = await getPortproxyRules();
      setRules(data);
    } catch (err) {
      const msg = String(err);
      setRules([]);
      setMessage(t("network.rules.fetchFailed", { error: msg }));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleAdd = async () => {
    const lp = parseInt(listenPort, 10);
    const cp = parseInt(connectPort, 10);
    if (isNaN(lp) || isNaN(cp) || !connectAddr.trim()) return;

    if (admin === false) {
      setMessage(t("network.rules.needAdminAdd"));
      return;
    }

    setAdding(true);
    setMessage(null);
    try {
      const msg = await addPortproxy(lp, connectAddr.trim(), cp);
      setMessage(msg);
      await refresh();
      setShowAdd(false);
      setListenPort("");
      setConnectPort("");
    } catch (err) {
      setMessage(t("network.rules.addFailed", { error: String(err) }));
    } finally {
      setAdding(false);
    }
  };

  const handleDelete = async (port: number) => {
    if (admin === false) {
      setMessage(t("network.rules.needAdminDelete"));
      return;
    }

    try {
      const msg = await deletePortproxy(port);
      setMessage(msg);
      await refresh();
    } catch (err) {
      setMessage(t("network.rules.deleteFailed", { error: String(err) }));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            {t("network.rules.title")}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t("network.rules.subtitle")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={refresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin-slow" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {t("common.refresh")}
          </button>
          <button
            onClick={() => setShowAdd(!showAdd)}
            disabled={admin === false}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            {t("network.rules.addRule")}
          </button>
        </div>
      </div>

      {admin === false && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs">
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
          <div>
            <div className="font-medium">{t("network.rules.noAdminWarning")}</div>
            <div className="mt-0.5 text-amber-300/80">
              {t("network.rules.noAdminDesc")}
            </div>
          </div>
        </div>
      )}

      {message && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-secondary/50 text-xs text-foreground">
          {message}
        </div>
      )}

      {showAdd && (
        <div className="rounded-xl border bg-card p-4 space-y-3">
          <h4 className="text-xs font-semibold text-foreground">{t("network.rules.newRule")}</h4>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-muted-foreground mb-1">
                {t("network.rules.listenPort")}
              </label>
              <input
                type="number"
                value={listenPort}
                onChange={(e) => setListenPort(e.target.value)}
                placeholder="8080"
                className="w-full h-8 px-2 rounded-md bg-secondary border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div>
              <label className="block text-[11px] text-muted-foreground mb-1">
                {t("network.rules.forwardAddress")}
              </label>
              <input
                type="text"
                value={connectAddr}
                onChange={(e) => setConnectAddr(e.target.value)}
                placeholder="127.0.0.1"
                className="w-full h-8 px-2 rounded-md bg-secondary border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div>
              <label className="block text-[11px] text-muted-foreground mb-1">
                {t("network.rules.forwardPort")}
              </label>
              <input
                type="number"
                value={connectPort}
                onChange={(e) => setConnectPort(e.target.value)}
                placeholder="80"
                className="w-full h-8 px-2 rounded-md bg-secondary border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>
          <button
            onClick={handleAdd}
            disabled={
              adding || admin === false || !listenPort.trim() || !connectAddr.trim() || !connectPort.trim()
            }
            className="w-full h-8 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
          >
            {adding && <Loader2 className="w-3 h-3 animate-spin-slow" />}
            {adding ? t("network.rules.addting") : t("network.rules.confirmAdd")}
          </button>
        </div>
      )}

      {rules.length === 0 && !loading ? (
        <div className="text-center py-12 text-muted-foreground text-xs">
          {t("network.rules.noRules")}
        </div>
      ) : (
        <div className="space-y-2">
          {rules.map((rule, i) => (
            <div
              key={i}
              className="flex items-center justify-between px-3 py-2 rounded-lg bg-card border"
            >
              <div className="flex items-center gap-3 text-xs">
                <span className="font-mono font-semibold text-foreground">
                  :{rule.listen_port}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="font-mono text-foreground">
                  {rule.connect_address}:{rule.connect_port}
                </span>
                <span className="text-muted-foreground">{rule.protocol}</span>
              </div>
              <button
                onClick={() => handleDelete(rule.listen_port)}
                disabled={admin === false}
                className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                title={t("network.rules.deleteRule")}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
