export type StoreEngine = "woocommerce" | "medusa";
export type StoreStatus = "provisioning" | "ready" | "failed";

export interface Store {
  id: string;
  name: string;
  engine: StoreEngine;
  status: StoreStatus;
  storefrontUrl?: string | null;
  adminUrl?: string | null;
  createdAt: string;
  errorMessage?: string | null;
}
