import { useState } from "react";

interface CreateStoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (name: string, engine: "woocommerce" | "medusa") => void;
}

export function CreateStoreModal({ isOpen, onClose, onCreate }: CreateStoreModalProps) {
  const [name, setName] = useState("");
  const [engine, setEngine] = useState<"woocommerce" | "medusa">("woocommerce");

  if (!isOpen) {
    return null;
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onCreate(name.trim(), engine);
    setName("");
    setEngine("woocommerce");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-6 animate-fade-in">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700/50 bg-gradient-to-br from-slate-800/80 to-slate-900/80 p-8 shadow-2xl backdrop-blur">
        <div className="flex items-start justify-between mb-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
              ✨ New Store
            </p>
            <h2 className="text-3xl font-bold text-white mt-2">Provision a storefront</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-600 px-3 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-700/50 transition"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <label className="block">
            <span className="text-sm font-semibold text-slate-300 block mb-2">Store name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g., Sunrise Supply"
              required
              className="w-full rounded-xl border border-slate-600 bg-slate-800/50 px-4 py-3 text-base text-white placeholder-slate-500 outline-none ring-blue-400 focus:ring-2 transition"
            />
          </label>

          <div className="space-y-3">
            <label className="block">
              <span className="text-sm font-semibold text-slate-300 block mb-3">Engine</span>
              <div className="space-y-2">
                <label className="flex items-center p-3 rounded-lg border cursor-pointer transition" style={{
                  borderColor: engine === "woocommerce" ? "#3b82f6" : "#475569",
                  backgroundColor: engine === "woocommerce" ? "rgba(59, 130, 246, 0.1)" : "rgba(71, 85, 105, 0.2)"
                }}>
                  <input
                    type="radio"
                    name="engine"
                    value="woocommerce"
                    checked={engine === "woocommerce"}
                    onChange={(e) => setEngine(e.target.value as "woocommerce" | "medusa")}
                    className="mr-3 cursor-pointer"
                  />
                  <div>
                    <div className="font-semibold text-white">WooCommerce</div>
                    <div className="text-xs text-slate-400">WordPress-based storefront</div>
                  </div>
                </label>
                <label className="flex items-center p-3 rounded-lg border cursor-pointer transition" style={{
                  borderColor: engine === "medusa" ? "#3b82f6" : "#475569",
                  backgroundColor: engine === "medusa" ? "rgba(59, 130, 246, 0.1)" : "rgba(71, 85, 105, 0.2)"
                }}>
                  <input
                    type="radio"
                    name="engine"
                    value="medusa"
                    checked={engine === "medusa"}
                    onChange={(e) => setEngine(e.target.value as "woocommerce" | "medusa")}
                    className="mr-3 cursor-pointer"
                  />
                  <div>
                    <div className="font-semibold text-white">Medusa</div>
                    <div className="text-xs text-slate-400">Headless commerce platform</div>
                  </div>
                </label>
              </div>
            </label>
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-gradient-to-r from-blue-500 to-cyan-500 px-4 py-3 text-sm font-bold uppercase tracking-wider text-white transition hover:shadow-lg hover:shadow-blue-500/50 hover:scale-105 mt-8"
          >
            🚀 Create store
          </button>
        </form>
      </div>
    </div>
  );
}
