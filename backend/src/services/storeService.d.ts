import { Store, StoreEngine, StoreStatus } from "../entities/Store";
export declare class StoreService {
    createStore(name: string, engine: StoreEngine): Promise<Store>;
    listStores(): Promise<Store[]>;
    getStoreById(id: string): Promise<Store | null>;
    deleteStore(id: string): Promise<boolean>;
    updateStatus(id: string, status: StoreStatus, updates?: Partial<Pick<Store, "storefrontUrl" | "adminUrl" | "namespace" | "errorMessage">>): Promise<Store | null>;
}
//# sourceMappingURL=storeService.d.ts.map