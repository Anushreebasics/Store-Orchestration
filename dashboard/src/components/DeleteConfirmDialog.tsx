interface DeleteConfirmDialogProps {
  isOpen: boolean;
  storeName: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteConfirmDialog({
  isOpen,
  storeName,
  onCancel,
  onConfirm,
}: DeleteConfirmDialogProps) {
  if (!isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-6 animate-fade-in">
      <div className="w-full max-w-md rounded-2xl border border-rose-600/30 bg-gradient-to-br from-rose-900/30 to-slate-900/50 p-8 shadow-2xl backdrop-blur">
        <h2 className="text-2xl font-bold text-white">
          🗑️ Delete <span className="text-rose-400">{storeName}</span>?
        </h2>
        <p className="mt-3 text-sm text-slate-300">
          This action cannot be undone. The store and all its data will be permanently removed from your cluster.
        </p>

        <div className="mt-8 flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 rounded-xl border border-slate-600 bg-slate-800/50 px-4 py-3 text-sm font-semibold text-slate-300 hover:bg-slate-700/50 transition"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 rounded-xl bg-gradient-to-r from-rose-600 to-rose-500 px-4 py-3 text-sm font-semibold text-white transition hover:shadow-lg hover:shadow-rose-500/50"
          >
            Delete permanently
          </button>
        </div>
      </div>
    </div>
  );
}
