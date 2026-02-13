import axios from "axios";

const API_BASE_URL = import.meta.env.VITE_API_URL ?? "http://api.127.0.0.1.nip.io";

const USER_ID_STORAGE_KEY = "store_platform_user_id";

function generateUserId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `user_${Math.random().toString(36).slice(2)}`;
}

function getUserId(): string {
  let stored = localStorage.getItem(USER_ID_STORAGE_KEY);
  if (!stored) {
    stored = generateUserId();
    localStorage.setItem(USER_ID_STORAGE_KEY, stored);
  }
  return stored;
}

const client = axios.create({
  baseURL: API_BASE_URL,
  headers: { "x-user-id": getUserId() },
});

export interface Store {
  id: string;
  name: string;
  engine: "woocommerce" | "medusa";
  status: "provisioning" | "ready" | "failed";
  storefrontUrl?: string | null;
  adminUrl?: string | null;
  createdAt: string;
  errorMessage?: string | null;
}

export const api = {
  async getStores(): Promise<Store[]> {
    const response = await client.get("/api/stores");
    return response.data;
  },

  async createStore(name: string, engine: Store["engine"]): Promise<Store> {
    const response = await client.post("/api/stores", { name, engine });
    return response.data;
  },

  async deleteStore(id: string): Promise<void> {
    await client.delete(`/api/stores/${id}`);
  },

  async getStore(id: string): Promise<Store> {
    const response = await axios.get(`${API_BASE_URL}/api/stores/${id}`);
    return response.data;
  },
};
