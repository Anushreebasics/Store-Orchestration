import { Request, Response } from "express";
import { StoreService } from "../services/storeService";
import { StoreEngine } from "../entities/Store";

const allowedEngines: StoreEngine[] = ["woocommerce", "medusa"];
const allowedStatuses = ["provisioning", "ready", "failed"] as const;

export class StoreController {
	private storeService: StoreService;

	constructor() {
		this.storeService = new StoreService();
	}

	private getUserId(req: Request): string | null {
		const headerValue = req.header("x-user-id");
		if (!headerValue || !headerValue.trim()) {
			return null;
		}
		return headerValue.trim();
	}

	private getUserIp(req: Request): string | null {
		const forwarded = req.headers["x-forwarded-for"];
		if (typeof forwarded === "string" && forwarded.trim()) {
			return forwarded.split(",")[0].trim();
		}
		return req.ip ?? null;
	}

	createStore = async (req: Request, res: Response) => {
		const ownerId = this.getUserId(req);
		if (!ownerId) {
			return res.status(400).json({ error: "x-user-id header is required" });
		}
		const userIp = this.getUserIp(req);
		const { name, engine } = req.body as { name?: string; engine?: StoreEngine };

		if (!name || typeof name !== "string" || name.trim().length < 2) {
			return res.status(400).json({ error: "Store name must be at least 2 characters" });
		}

		if (!engine || !allowedEngines.includes(engine)) {
			return res.status(400).json({ error: "Engine must be 'woocommerce' or 'medusa'" });
		}

		try {
			const store = await this.storeService.createStore(name.trim(), engine, ownerId, userIp);
			return res.status(201).json(store);
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unable to create store";

			// Quota exceeded - 429 Too Many Requests
			if (message.includes("quota exceeded") || message.includes("quota")) {
				return res.status(429).json({
					error: message,
					code: "QUOTA_EXCEEDED",
				});
			}

			// Concurrent limit - 429 Too Many Requests
			if (message.includes("Too many concurrent") || message.includes("concurrent")) {
				return res.status(429).json({
					error: message,
					code: "CONCURRENT_LIMIT_EXCEEDED",
				});
			}

			// Queue failure - 503 Service Unavailable
			if (message.includes("queue")) {
				return res.status(503).json({
					error: message,
					code: "PROVISIONING_UNAVAILABLE",
				});
			}

			// Generic bad request
			return res.status(400).json({ error: message });
		}
	};

	listStores = async (_req: Request, res: Response) => {
		const stores = await this.storeService.listStores();
		return res.json(stores);
	};

	getStore = async (req: Request, res: Response) => {
		const store = await this.storeService.getStoreById(req.params.id as string);
		if (!store) {
			return res.status(404).json({ error: "Store not found" });
		}
		return res.json(store);
	};

	deleteStore = async (req: Request, res: Response) => {
		const ownerId = this.getUserId(req);
		if (!ownerId) {
			return res.status(400).json({ error: "x-user-id header is required" });
		}
		const userIp = this.getUserIp(req);
		const storeId = req.params.id as string;

		// First verify store exists and ownership
		const store = await this.storeService.getStoreById(storeId);
		if (!store) {
			return res.status(404).json({ error: "Store not found" });
		}

		if (store.ownerId !== ownerId) {
			return res.status(403).json({ error: "Unauthorized: you do not own this store" });
		}

		const deleted = await this.storeService.deleteStore(storeId, ownerId, userIp);
		if (!deleted) {
			return res.status(500).json({ error: "Failed to delete store" });
		}
		return res.status(204).send();
	};

	updateStore = async (req: Request, res: Response) => {
		const { status, storefrontUrl, adminUrl, namespace, errorMessage } = req.body as {
			status?: string;
			storefrontUrl?: string | null;
			adminUrl?: string | null;
			namespace?: string | null;
			errorMessage?: string | null;
		};

		if (!status || !allowedStatuses.includes(status as typeof allowedStatuses[number])) {
			return res.status(400).json({ error: "Status must be provisioning, ready, or failed" });
		}

		const updates: any = {};
		if (storefrontUrl !== undefined) updates.storefrontUrl = storefrontUrl;
		if (adminUrl !== undefined) updates.adminUrl = adminUrl;
		if (namespace !== undefined) updates.namespace = namespace;
		if (errorMessage !== undefined) updates.errorMessage = errorMessage;

		const store = await this.storeService.updateStatus(req.params.id as string, status as any, updates);

		if (!store) {
			return res.status(404).json({ error: "Store not found" });
		}

		return res.json(store);
	};
}
