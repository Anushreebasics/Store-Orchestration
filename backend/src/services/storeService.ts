import { getDataSource } from "../config/database";
import { Store, StoreEngine, StoreStatus } from "../entities/Store";
import { AuditLogService } from "./auditLogService";
import { getProvisionQueue } from "./queue";
import { loadAbusePrevention } from "../utils/abusePrevention";

export class StoreService {
	private auditLogService = new AuditLogService();
	private abuseConfig = loadAbusePrevention();

	private getMaxStoresPerUser(): number | null {
		return this.abuseConfig.maxStoresPerUser;
	}

	private getProvisionTimeoutMs(): number {
		return this.abuseConfig.provisioningTimeoutMs;
	}

	private getMaxConcurrentProvisionsPerUser(): number | null {
		return this.abuseConfig.maxConcurrentProvisionsPerUser;
	}

	async createStore(name: string, engine: StoreEngine, ownerId: string, userIp?: string | null): Promise<Store> {
		const dataSource = await getDataSource();
		const repo = dataSource.getRepository(Store);

		// Check maximum total stores per user
		const maxStores = this.getMaxStoresPerUser();
		if (maxStores) {
			const existingCount = await repo.count({ where: { ownerId } });
			if (existingCount >= maxStores) {
				await this.auditLogService.record({
					storeId: "N/A",
					action: "store.create_rejected.quota_exceeded",
					ownerId,
					userIp: userIp ?? null,
					metadata: {
						reason: "Maximum stores per user exceeded",
						limit: maxStores,
						current: existingCount,
						name,
						engine,
					},
				});
				throw new Error(
					`Store quota exceeded: user cannot create more than ${maxStores} stores`
				);
			}
		}

		// Check maximum concurrent provisioning per user
		const maxConcurrent = this.getMaxConcurrentProvisionsPerUser();
		if (maxConcurrent) {
			const provisioningCount = await repo.count({
				where: { ownerId, status: "provisioning" },
			});
			if (provisioningCount >= maxConcurrent) {
				await this.auditLogService.record({
					storeId: "N/A",
					action: "store.create_rejected.concurrent_limit",
					ownerId,
					userIp: userIp ?? null,
					metadata: {
						reason: "Too many concurrent provisions",
						limit: maxConcurrent,
						current: provisioningCount,
						name,
						engine,
					},
				});
				throw new Error(
					`Too many concurrent provisions: wait for existing stores to finish provisioning (max ${maxConcurrent} concurrent)`
				);
			}
		}

		const store = repo.create({
			name,
			engine,
			status: "provisioning",
			ownerId,
		});

		const savedStore = await repo.save(store);

		// Queue the provisioning job
		try {
			const queue = await getProvisionQueue();
			await queue.add(
				{ storeId: savedStore.id, engine },
				{
					attempts: 3,
					backoff: { type: "exponential", delay: 2000 },
					timeout: this.getProvisionTimeoutMs(),
				}
			);
		} catch (error) {
			console.error("Failed to queue provisioning job:", error);
			// Still record audit log even if queuing fails
			await this.auditLogService.record({
				storeId: savedStore.id,
				action: "store.create.queue_failed",
				ownerId,
				userIp: userIp ?? null,
				metadata: {
					engine,
					name,
					error: error instanceof Error ? error.message : String(error),
				},
			});
			throw new Error("Failed to queue provisioning job. Store created but unable to start provisioning.");
		}

		await this.auditLogService.record({
			storeId: savedStore.id,
			action: "store.created",
			ownerId,
			userIp: userIp ?? null,
			metadata: { engine, name, namespace: `store-${savedStore.id}` },
		});

		return savedStore;
	}

	async listStores(): Promise<Store[]> {
		const dataSource = await getDataSource();
		const repo = dataSource.getRepository(Store);
		return repo.find({ order: { createdAt: "DESC" } });
	}

	async getStoreById(id: string): Promise<Store | null> {
		const dataSource = await getDataSource();
		const repo = dataSource.getRepository(Store);
		return repo.findOne({ where: { id } });
	}

	async deleteStore(id: string, ownerId: string, userIp?: string | null): Promise<boolean> {
		const dataSource = await getDataSource();
		const repo = dataSource.getRepository(Store);
		const store = await repo.findOne({ where: { id } });
		if (!store) {
			// Log deletion attempt for non-existent store (potential abuse)
			await this.auditLogService.record({
				storeId: id,
				action: "store.delete_attempted.not_found",
				ownerId,
				userIp: userIp ?? null,
				metadata: { reason: "Store not found" },
			});
			return false;
		}

		// Verify ownership
		if (store.ownerId !== ownerId) {
			await this.auditLogService.record({
				storeId: id,
				action: "store.delete_attempted.unauthorized",
				ownerId,
				userIp: userIp ?? null,
				metadata: {
					reason: "Unauthorized deletion attempt",
					actualOwner: store.ownerId,
				},
			});
			return false;
		}

		// Queue deletion job in orchestrator
		try {
			const queue = await getProvisionQueue();
			await queue.add(
				{ storeId: id, engine: store.engine },
				{
					jobId: `delete-${id}`,
					priority: 10, // High priority for cleanup
					removeOnComplete: true,
					removeOnFail: false,
				}
			);
		} catch (error) {
			console.error(`Failed to queue deletion job for store ${id}:`, error);
			// Continue with database deletion even if queuing fails
		}

		const result = await repo.delete({ id });
		if ((result.affected ?? 0) > 0) {
			await this.auditLogService.record({
				storeId: id,
				action: "store.deleted",
				ownerId,
				userIp: userIp ?? null,
				metadata: {
					name: store.name,
					engine: store.engine,
					namespace: store.namespace,
					status: store.status,
					provisioning_duration_ms: store.updatedAt.getTime() - store.createdAt.getTime(),
				},
			});
			return true;
		}

		return false;
	}

	async updateStatus(
		id: string,
		status: StoreStatus,
		updates?: Partial<Pick<Store, "storefrontUrl" | "adminUrl" | "namespace" | "errorMessage">>
	): Promise<Store | null> {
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
