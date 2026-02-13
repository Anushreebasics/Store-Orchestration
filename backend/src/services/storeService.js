import { getDataSource } from "../config/database";
import { Store, StoreEngine, StoreStatus } from "../entities/Store";
export class StoreService {
    async createStore(name, engine) {
        const dataSource = await getDataSource();
        const repo = dataSource.getRepository(Store);
        const store = repo.create({
            name,
            engine,
            status: "provisioning",
        });
        return repo.save(store);
    }
    async listStores() {
        const dataSource = await getDataSource();
        const repo = dataSource.getRepository(Store);
        return repo.find({ order: { createdAt: "DESC" } });
    }
    async getStoreById(id) {
        const dataSource = await getDataSource();
        const repo = dataSource.getRepository(Store);
        return repo.findOne({ where: { id } });
    }
    async deleteStore(id) {
        const dataSource = await getDataSource();
        const repo = dataSource.getRepository(Store);
        const result = await repo.delete({ id });
        return (result.affected ?? 0) > 0;
    }
    async updateStatus(id, status, updates) {
        const dataSource = await getDataSource();
        const repo = dataSource.getRepository(Store);
        const store = await repo.findOne({ where: { id } });
        if (!store) {
            return null;
        }
        store.status = status;
        if (updates) {
            Object.assign(store, updates);
        }
        return repo.save(store);
    }
}
//# sourceMappingURL=storeService.js.map