import { useMemo, useState } from "react";
import { CreateStoreModal } from "../components/CreateStoreModal";
import { DeleteConfirmDialog } from "../components/DeleteConfirmDialog";
import { StoreList } from "../components/StoreList";
import { StoreMetrics } from "../components/StoreMetrics";
import { ActivityLog } from "../components/ActivityLog";
import { useStores } from "../hooks/useStores";
import type { Store, StoreEngine } from "../types/store";

export function Dashboard() {
  const { storesQuery, createStore, deleteStore } = useStores();
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Store | null>(null);

  const stores = useMemo(() => storesQuery.data ?? [], [storesQuery.data]);

  const handleCreate = (name: string, engine: StoreEngine) => {
    createStore.mutate({ name, engine });
  };

  const handleDelete = (id: string) => {
    const target = stores.find((store) => store.id === id) ?? null;
    setDeleteTarget(target);
  };

  const confirmDelete = () => {
    if (!deleteTarget) {
      return;
    }
    deleteStore.mutate(deleteTarget.id);
    setDeleteTarget(null);
  };

  return (
    <div className="min-h-screen text-white">
      <div className="mx-auto max-w-7xl px-6 py-16">
        {/* Header */}
        <header className="mb-12 flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
          <div className="space-y-4 animate-fade-in">
            <div className="inline-block rounded-full bg-gradient-to-r from-blue-500/20 to-cyan-500/20 px-4 py-2 border border-blue-400/30">
              <p className="text-xs font-semibold uppercase tracking-widest bg-gradient-to-r from-blue-400 to-cyan-400 bg-clip-text text-transparent">
                🚀 Store Provisioning
              </p>
            </div>
            <h1 className="text-4xl md:text-5xl font-bold leading-tight">
              <span className="bg-gradient-to-r from-blue-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
                Create ecommerce stores
              </span>
              <br />
              <span className="text-white">in minutes</span>
            </h1>
            <p className="max-w-xl text-base text-slate-300">
              Provision WooCommerce or Medusa storefronts in isolated Kubernetes namespaces.
            </p>
          </div>
          <button
            onClick={() => setCreateOpen(true)}
            className="group relative inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-blue-500 to-cyan-500 px-8 py-4 text-sm font-bold uppercase tracking-wider text-white shadow-lg shadow-blue-500/30 transition-all hover:shadow-xl hover:shadow-blue-500/50 hover:scale-105"
          >
            <span>✨</span>
            <span>New store</span>
          </button>
        </header>

        {/* Two Column Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Content - Left Side */}
          <div className="lg:col-span-2 space-y-12">
            {/* Stores Section */}
            <section className="space-y-6">
              {storesQuery.isLoading ? (
                <div className="space-y-4">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-24 rounded-2xl border border-slate-700/50 bg-slate-800/30 animate-shimmer"
                    />
                  ))}
                </div>
              ) : storesQuery.isError ? (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-6 py-8 text-center">
                  <p className="text-rose-300">❌ Unable to load stores</p>
                  <p className="mt-2 text-sm text-rose-200">Check the API connection and try again.</p>
                </div>
              ) : (
                <div className="animate-fade-in">
                  <StoreList stores={stores} onDelete={handleDelete} />
                </div>
              )}
            </section>

            {/* Activity Log Section */}
            <section className="space-y-6">
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-white">📋 Recent Activity</h2>
                <p className="text-sm text-slate-400">Latest operations and system events</p>
              </div>
              <div className="animate-fade-in">
                <ActivityLog />
              </div>
            </section>
          </div>

          {/* Metrics Sidebar - Right Side */}
          <aside className="lg:col-span-1">
            <div className="sticky top-6">
              <StoreMetrics />
            </div>
          </aside>
        </div>
      </div>

      <CreateStoreModal
        isOpen={isCreateOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={handleCreate}
      />

      <DeleteConfirmDialog
        isOpen={Boolean(deleteTarget)}
        storeName={deleteTarget?.name ?? "this store"}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
