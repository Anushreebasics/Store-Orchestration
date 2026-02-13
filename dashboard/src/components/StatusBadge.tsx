import type { StoreStatus } from "../types/store";

const STATUS_STYLES: Record<StoreStatus, string> = {
  provisioning: "bg-amber-500/20 text-amber-300 border-amber-500/50",
  ready: "bg-emerald-500/20 text-emerald-300 border-emerald-500/50",
  failed: "bg-rose-500/20 text-rose-300 border-rose-500/50",
};

const STATUS_LABELS: Record<StoreStatus, string> = {
  provisioning: "Provisioning",
  ready: "Ready",
  failed: "Failed",
};

interface StatusBadgeProps {
  status: StoreStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const STATUS_EMOJIS: Record<StoreStatus, string> = {
    provisioning: "⚡",
    ready: "✅",
    failed: "❌",
  };

  return (
    <div className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold uppercase tracking-wider ${STATUS_STYLES[status]}`}>
      <span className={status === 'provisioning' ? 'animate-pulse-subtle' : ''}>
        {STATUS_EMOJIS[status]}
      </span>
      {STATUS_LABELS[status]}
    </div>
  );
}
