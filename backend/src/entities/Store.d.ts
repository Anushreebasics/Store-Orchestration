export type StoreEngine = "woocommerce" | "medusa";
export type StoreStatus = "provisioning" | "ready" | "failed";
export declare class Store {
    id: string;
    name: string;
    engine: StoreEngine;
    status: StoreStatus;
    storefrontUrl: string | null;
    adminUrl: string | null;
    namespace: string | null;
    errorMessage: string | null;
    createdAt: Date;
    updatedAt: Date;
}
//# sourceMappingURL=Store.d.ts.map