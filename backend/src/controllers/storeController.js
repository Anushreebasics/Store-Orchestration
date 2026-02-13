import { Request, Response } from "express";
import { StoreService } from "../services/storeService";
import { StoreEngine } from "../entities/Store";
const allowedEngines = ["woocommerce", "medusa"];
const allowedStatuses = ["provisioning", "ready", "failed"];
export class StoreController {
    storeService;
    constructor() {
        this.storeService = new StoreService();
    }
    createStore = async (req, res) => {
        const { name, engine } = req.body;
        if (!name || typeof name !== "string" || name.trim().length < 2) {
            return res.status(400).json({ error: "Store name must be at least 2 characters" });
        }
        if (!engine || !allowedEngines.includes(engine)) {
            return res.status(400).json({ error: "Engine must be 'woocommerce' or 'medusa'" });
        }
        const store = await this.storeService.createStore(name.trim(), engine);
        return res.status(201).json(store);
    };
    listStores = async (_req, res) => {
        const stores = await this.storeService.listStores();
        return res.json(stores);
    };
    getStore = async (req, res) => {
        const store = await this.storeService.getStoreById(req.params.id);
        if (!store) {
            return res.status(404).json({ error: "Store not found" });
        }
        return res.json(store);
    };
    deleteStore = async (req, res) => {
        const deleted = await this.storeService.deleteStore(req.params.id);
        if (!deleted) {
            return res.status(404).json({ error: "Store not found" });
        }
        return res.status(204).send();
    };
    updateStore = async (req, res) => {
        const { status, storefrontUrl, adminUrl, namespace, errorMessage } = req.body;
        if (!status || !allowedStatuses.includes(status)) {
            return res.status(400).json({ error: "Status must be provisioning, ready, or failed" });
        }
        const store = await this.storeService.updateStatus(req.params.id, status, {
            storefrontUrl,
            adminUrl,
            namespace,
            errorMessage,
        });
        if (!store) {
            return res.status(404).json({ error: "Store not found" });
        }
        return res.json(store);
    };
}
//# sourceMappingURL=storeController.js.map