import type { Store } from "../types/store";
import { StoreCard } from "./StoreCard";

interface StoreListProps {
  stores: Store[];
  onDelete: (id: string) => void;
}

export function StoreList({ stores, onDelete }: StoreListProps) {
  if (stores.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-600 bg-slate-800/30 px-8 py-16 text-center">
        <p className="text-2xl font-semibold text-slate-400 mb-2">✨ No stores yet</p>
        <p className="text-slate-400">Create your first store to get started</p>
      </div>
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 auto-rows-max">
      {stores.map((store, index) => (
        <div
          key={store.id}
          style={{
            animationDelay: `${index * 50}ms`,
          }}
          className="animate-fade-in"
        >
          <StoreCard store={store} onDelete={onDelete} />
        </div>
      ))}
    </div>
  );
}
