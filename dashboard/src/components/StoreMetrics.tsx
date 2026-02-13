import { useQuery } from "@tanstack/react-query";

interface Metrics {
  totalStores: number;
  storesByStatus: Record<string, number>;
  storesByEngine: Record<string, number>;
  averageProvisioningDurationMs: number | null;
}

const API_BASE = import.meta.env.VITE_API_URL || "http://api.127.0.0.1.nip.io";

export function StoreMetrics() {
  const metricsQuery = useQuery({
    queryKey: ["metrics"],
    queryFn: async (): Promise<Metrics> => {
      const res = await fetch(`${API_BASE}/api/metrics`);
      if (!res.ok) throw new Error("Failed to fetch metrics");
      return res.json();
    },
    refetchInterval: 30000, // Refetch every 30 seconds
  });

  if (metricsQuery.isLoading) {
    return (
      <div className="rounded-2xl border border-slate-700/50 bg-slate-800/30 p-6 animate-pulse">
        <div className="h-6 bg-slate-700/50 rounded w-1/2 mb-6"></div>
        <div className="space-y-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 bg-slate-700/50 rounded"></div>
          ))}
        </div>
      </div>
    );
  }

  if (metricsQuery.isError || !metricsQuery.data) {
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6">
        <p className="text-sm text-amber-300">⚠️ Unable to load metrics</p>
      </div>
    );
  }

  const metrics = metricsQuery.data;
  const provisioningCount = metrics.storesByStatus["provisioning"] || 0;
  const readyCount = metrics.storesByStatus["ready"] || 0;
  const failedCount = metrics.storesByStatus["failed"] || 0;

  return (
    <div className="rounded-2xl border border-slate-700/50 bg-gradient-to-br from-slate-800/40 to-slate-900/40 backdrop-blur-sm p-6 space-y-6 shadow-xl">
      {/* Header */}
      <div className="flex items-center gap-3 pb-4 border-b border-slate-700/50">
        <span className="text-2xl">📊</span>
        <div>
          <h3 className="text-lg font-bold text-white">Platform Overview</h3>
          <p className="text-xs text-slate-400">Real-time metrics</p>
        </div>
      </div>

      {/* Total Stores - Prominent */}
      <div className="rounded-xl bg-gradient-to-br from-blue-500/20 to-cyan-500/20 border border-blue-400/30 p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">Total Stores</p>
            <p className="mt-2 text-4xl font-bold text-white">{metrics.totalStores}</p>
          </div>
          <span className="text-5xl opacity-80">🏪</span>
        </div>
      </div>

      {/* Status Breakdown */}
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">By Status</p>
        
        <div className="rounded-lg bg-gradient-to-r from-emerald-500/10 to-emerald-500/5 border border-emerald-500/20 p-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xl">✅</span>
              <span className="text-sm text-slate-300">Ready</span>
            </div>
            <span className="text-xl font-bold text-emerald-400">{readyCount}</span>
          </div>
        </div>

        <div className="rounded-lg bg-gradient-to-r from-cyan-500/10 to-cyan-500/5 border border-cyan-500/20 p-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xl">⚙️</span>
              <span className="text-sm text-slate-300">Provisioning</span>
            </div>
            <span className="text-xl font-bold text-cyan-400">{provisioningCount}</span>
          </div>
        </div>

        <div className="rounded-lg bg-gradient-to-r from-rose-500/10 to-rose-500/5 border border-rose-500/20 p-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xl">❌</span>
              <span className="text-sm text-slate-300">Failed</span>
            </div>
            <span className="text-xl font-bold text-rose-400">{failedCount}</span>
          </div>
        </div>
      </div>

      {/* Engine Breakdown */}
      <div className="space-y-3 pt-4 border-t border-slate-700/50">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">By Engine</p>
        <div className="space-y-2">
          {Object.entries(metrics.storesByEngine).map(([engine, count]) => (
            <div key={engine} className="flex items-center justify-between py-2 px-3 rounded-lg bg-slate-700/20 hover:bg-slate-700/30 transition-colors">
              <span className="text-sm text-slate-300 capitalize">{engine}</span>
              <span className="text-lg font-semibold text-cyan-400">{count}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Auto-refresh indicator */}
      <div className="pt-4 border-t border-slate-700/50">
        <p className="text-xs text-slate-500 text-center">Auto-refreshes every 30s</p>
      </div>
    </div>
  );
}
