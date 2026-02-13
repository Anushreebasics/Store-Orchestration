import { getDataSource } from "../config/database";
import { AuditLog } from "../entities/AuditLog";
import { Store } from "../entities/Store";

export interface MetricsData {
	stores: {
		total: number;
		byStatus: Record<string, number>;
		byEngine: Record<string, number>;
	};
	provisioning: {
		created24h: number;
		failed24h: number;
		failureRate24h: number; // percentage
		averageDurationMs: number;
		avgDurationSeconds: number;
		minDurationSeconds: number;
		maxDurationSeconds: number;
	};
	quota: {
		rejections24h: number;
		concurrentRejections24h: number;
	};
	activity: AuditLog[];
}

export interface FailureAnalysis {
	failureCount: number;
	byReason: Record<string, number>;
	recentFailures: Array<{
		storeId: string;
		storeName: string;
		reason: string;
		timestamp: Date;
		details: Record<string, unknown> | null;
	}>;
}

/**
 * Metrics Service
 * Aggregates operational metrics and provides observability data
 */
export class MetricsService {
	/**
	 * Get comprehensive metrics snapshot
	 */
	async getMetrics(): Promise<MetricsData> {
		const dataSource = await getDataSource();
		const storeRepo = dataSource.getRepository(Store);
		const auditRepo = dataSource.getRepository(AuditLog);

		// Store statistics
		const [stores, storeCount] = await storeRepo.findAndCount();
		const byStatus = this.groupBy(stores, "status");
		const byEngine = this.groupBy(stores, "engine");

		// Provisioning statistics (24 hours)
		const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

		// Created in last 24h
		const created24h = await auditRepo.count({
			where: {
				action: "store.created",
				createdAt: { $gte: last24h } as any,
			},
		});

		// Failed in last 24h
		const failureActions = [
			"store.status_update.failed",
			"store.delete_attempted.unauthorized",
			"store.create.queue_failed",
		];
		const failed24h = await auditRepo
			.createQueryBuilder("log")
			.where("log.action LIKE :action", { action: "%failed%" })
			.andWhere("log.createdAt >= :since", { since: last24h })
			.getCount();

		const failureRate24h = created24h > 0 ? (failed24h / created24h) * 100 : 0;

		// Provisioning duration (completed stores)
		const durationStats = await this.getProvisioningDurationStats();

		// Quota rejections
		const quotaRejections24h = await auditRepo.count({
			where: {
				action: "store.create_rejected.quota_exceeded",
				createdAt: { $gte: last24h } as any,
			},
		});

		const concurrentRejections24h = await auditRepo.count({
			where: {
				action: "store.create_rejected.concurrent_limit",
				createdAt: { $gte: last24h } as any,
			},
		});

		// Recent activity (last 10 events)
		const recentActivity = await auditRepo.find({
			order: { createdAt: "DESC" },
			take: 10,
		});

		return {
			stores: {
				total: storeCount,
				byStatus: byStatus,
				byEngine: byEngine,
			},
			provisioning: {
				created24h,
				failed24h,
				failureRate24h: Math.round(failureRate24h * 100) / 100,
				averageDurationMs: durationStats.avg,
				avgDurationSeconds: Math.round(durationStats.avg / 1000),
				minDurationSeconds: Math.round(durationStats.min / 1000),
				maxDurationSeconds: Math.round(durationStats.max / 1000),
			},
			quota: {
				rejections24h: quotaRejections24h,
				concurrentRejections24h,
			},
			activity: recentActivity,
		};
	}

	/**
	 * Get detailed failure analysis
	 */
	async getFailureAnalysis(): Promise<FailureAnalysis> {
		const dataSource = await getDataSource();
		const auditRepo = dataSource.getRepository(AuditLog);
		const storeRepo = dataSource.getRepository(Store);

		// All failure events in last 7 days
		const last7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
		const failures = await auditRepo.find({
			where: {
				createdAt: { $gte: last7d } as any,
			},
		});

		// Filter to failure-related actions
		const failureEvents = failures.filter((log) =>
			log.action.includes("failed") || log.action.includes("rejected")
		);

		// Group by reason
		const byReason: Record<string, number> = {};
		for (const event of failureEvents) {
			const reason = this.extractFailureReason(event);
			byReason[reason] = (byReason[reason] || 0) + 1;
		}

		// Get recent failures with store details
		const recent = failureEvents.slice(0, 20);
		const recentFailures = [];

		for (const event of recent) {
			if (event.storeId === "N/A") continue;

			const store = await storeRepo.findOne({ where: { id: event.storeId } });
			recentFailures.push({
				storeId: event.storeId,
				storeName: store?.name || "Unknown",
				reason: this.extractFailureReason(event),
				timestamp: event.createdAt,
				details: event.metadata,
			});
		}

		return {
			failureCount: failureEvents.length,
			byReason,
			recentFailures,
		};
	}

	/**
	 * Get activity log for a specific store
	 */
	async getStoreActivity(storeId: string, limit: number = 20): Promise<AuditLog[]> {
		const dataSource = await getDataSource();
		const auditRepo = dataSource.getRepository(AuditLog);

		return auditRepo.find({
			where: { storeId },
			order: { createdAt: "DESC" },
			take: Math.min(limit, 100),
		});
	}

	/**
	 * Get provisioning duration statistics
	 * Calculates min, max, avg duration for completed provisions
	 */
	private async getProvisioningDurationStats(): Promise<{
		min: number;
		max: number;
		avg: number;
	}> {
		const dataSource = await getDataSource();
		const auditRepo = dataSource.getRepository(AuditLog);

		const result = await auditRepo
			.createQueryBuilder("log")
			.select("AVG(CAST(log.metadata->>'provisioning_duration_ms' AS INTEGER))", "avg")
			.addSelect("MIN(CAST(log.metadata->>'provisioning_duration_ms' AS INTEGER))", "min")
			.addSelect("MAX(CAST(log.metadata->>'provisioning_duration_ms' AS INTEGER))", "max")
			.where("log.action = :action", { action: "store.deleted" })
			.andWhere("log.metadata->>'provisioning_duration_ms' IS NOT NULL")
			.getRawOne();

		const toNum = (val: any) => (val ? Math.round(parseFloat(val)) : 0);

		return {
			min: toNum(result?.min),
			max: toNum(result?.max),
			avg: toNum(result?.avg) || 0,
		};
	}

	/**
	 * Extract human-readable failure reason from audit log
	 */
	private extractFailureReason(log: AuditLog): string {
		const action = log.action;
		const metadata = log.metadata || {};

		if (action === "store.create_rejected.quota_exceeded") {
			return "Quota Exceeded";
		}
		if (action === "store.create_rejected.concurrent_limit") {
			return "Concurrent Limit Exceeded";
		}
		if (action === "store.delete_attempted.unauthorized") {
			return "Unauthorized Deletion";
		}
		if (action === "store.delete_attempted.not_found") {
			return "Store Not Found";
		}
		if (action === "store.create.queue_failed") {
			const error = metadata.error as string;
			if (error?.includes("timeout")) return "Provisioning Timeout";
			if (error?.includes("queue")) return "Queue Failure";
			return "Provisioning Failure";
		}
		if (action.includes("failed")) {
			return (metadata.reason as string) || "Unknown Failure";
		}

		return "Other";
	}

	/**
	 * Group array of objects by a property
	 */
	private groupBy<T extends Record<K, any>, K extends keyof T>(
		arr: T[],
		key: K
	): Record<string, number> {
		return arr.reduce((acc: Record<string, number>, obj: T) => {
			const k = String(obj[key]);
			acc[k] = (acc[k] || 0) + 1;
			return acc;
		}, {});
	}
}
