import { format } from "date-fns";
import type { Store } from "../types/store";
import { StatusBadge } from "./StatusBadge";

interface StoreCardProps {
  store: Store;
  onDelete: (id: string) => void;
}

export function StoreCard({ store, onDelete }: StoreCardProps) {
  const createdAt = format(new Date(store.createdAt), "MMM d, yyyy HH:mm");
  const engineLabel = store.engine === "woocommerce" ? "WooCommerce Store" : "Medusa Store";
  const engineIcon = store.engine === "woocommerce" ? "🛒" : "📦";

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-700/50 bg-gradient-to-br from-slate-800/50 to-slate-900/50 p-6 shadow-xl backdrop-blur transition-all hover:border-slate-600 hover:shadow-2xl hover:shadow-blue-500/10">
      {/* Gradient overlay */}
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-blue-500/0 via-transparent to-cyan-500/0 opacity-0 transition-opacity group-hover:opacity-20" />
      
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
            {engineIcon} {engineLabel}
          </p>
          <h3 className="text-2xl font-bold text-white">{store.name}</h3>
        </div>
        <StatusBadge status={store.status} />
      </div>

      <div className="mt-6 space-y-3 text-sm text-slate-300">
        <p className="text-xs text-slate-500">📅 Created {createdAt}</p>
        
        <div className="space-y-2">
          {store.storefrontUrl ? (
            <a
              href={store.storefrontUrl}
              target="_blank"
              rel="noreferrer"
              className="group/link inline-flex items-center gap-2 text-cyan-400 hover:text-cyan-300 transition"
            >
              <span>🏪</span>
              <span className="underline underline-offset-2">Visit Storefront</span>
              <span className="text-xs opacity-0 group-hover/link:opacity-100 transition">→</span>
            </a>
          ) : (
            <p className="text-xs text-slate-500">⏳ Storefront pending</p>
          )}
          {store.adminUrl ? (
            <a
              href={store.adminUrl}
              target="_blank"
              rel="noreferrer"
              className="group/link inline-flex items-center gap-2 text-emerald-400 hover:text-emerald-300 transition"
            >
              <span>⚙️</span>
              <span className="underline underline-offset-2">Admin Panel</span>
              <span className="text-xs opacity-0 group-hover/link:opacity-100 transition">→</span>
            </a>
          ) : (
            <p className="text-xs text-slate-500">⏳ Admin pending</p>
          )}
        </div>
      </div>

      {store.status === "failed" && store.errorMessage ? (
        <p className="mt-4 rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
          ⚠️ {store.errorMessage}
        </p>
      ) : null}

      <button
        onClick={() => onDelete(store.id)}
        className="mt-6 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-400 transition hover:text-rose-300"
      >
        <span>🗑️</span>
        <span>Delete store</span>
      </button>
    </div>
  );
}
