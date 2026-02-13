import { Request, Response } from "express";
import { getDataSource } from "../config/database";
import { AuditLog } from "../entities/AuditLog";

export class AuditLogController {
	private getUserId(req: Request): string | null {
		const headerValue = req.header("x-user-id");
		if (!headerValue || !headerValue.trim()) {
			return null;
		}
		return headerValue.trim();
	}

	/**
	 * List audit logs for a specific user
	 * Only returns logs for stores owned by the authenticated user
	 */
	listUserAuditLogs = async (req: Request, res: Response) => {
		const ownerId = this.getUserId(req);
		if (!ownerId) {
			return res.status(400).json({ error: "x-user-id header is required" });
		}

		const limitStr = (req.query.limit as string | undefined) ?? "50";
		const offsetStr = (req.query.offset as string | undefined) ?? "0";
		const limitNum = Math.min(Math.max(1, parseInt(limitStr) || 50), 500); // Max 500, default 50
		const offsetNum = Math.max(0, parseInt(offsetStr) || 0);

		try {
			const dataSource = await getDataSource();
			const repo = dataSource.getRepository(AuditLog);

			const [logs, total] = await repo.findAndCount({
				where: { ownerId },
				order: { createdAt: "DESC" },
				take: limitNum,
				skip: offsetNum,
			});

			return res.json({
				data: logs,
				pagination: {
					limit: limitNum,
					offset: offsetNum,
					total,
					hasMore: offsetNum + limitNum < total,
				},
			});
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to retrieve audit logs";
			return res.status(500).json({ error: message });
		}
	};

	/**
	 * List audit logs for a specific store (requires ownership verification)
	 */
	listStoreAuditLogs = async (req: Request, res: Response) => {
		const ownerId = this.getUserId(req);
		if (!ownerId) {
			return res.status(400).json({ error: "x-user-id header is required" });
		}

		const storeId = req.params.storeId as string;
		const limitStr = (req.query.limit as string | undefined) ?? "30";
		const offsetStr = (req.query.offset as string | undefined) ?? "0";
		const limitNum = Math.min(Math.max(1, parseInt(limitStr) || 30), 100);
		const offsetNum = Math.max(0, parseInt(offsetStr) || 0);

		try {
			const dataSource = await getDataSource();
			const auditRepo = dataSource.getRepository(AuditLog);
			const storeRepo = dataSource.getRepository("Store");

			// Verify ownership
			const store = await storeRepo.findOne({ where: { id: storeId } });
			if (!store) {
				return res.status(404).json({ error: "Store not found" });
			}
			if (store.ownerId !== ownerId) {
				return res.status(403).json({ error: "Unauthorized: You do not own this store" });
			}

			const [logs, total] = await auditRepo.findAndCount({
				where: { storeId },
				order: { createdAt: "DESC" },
				take: limitNum,
				skip: offsetNum,
			});

			return res.json({
				data: logs,
				pagination: {
					limit: limitNum,
					offset: offsetNum,
					total,
					hasMore: offsetNum + limitNum < total,
				},
			});
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to retrieve audit logs";
			return res.status(500).json({ error: message });
		}
	};

	/**
	 * Get audit summary for a user
	 * Shows counts of actions and most recent activities
	 */
	getAuditSummary = async (req: Request, res: Response) => {
		const ownerId = this.getUserId(req);
		if (!ownerId) {
			return res.status(400).json({ error: "x-user-id header is required" });
		}

		try {
			const dataSource = await getDataSource();
			const repo = dataSource.getRepository(AuditLog);

			// Get action counts
			const raw = await repo
				.createQueryBuilder("log")
				.select("log.action", "action")
				.addSelect("COUNT(*)", "count")
				.where("log.ownerId = :ownerId", { ownerId })
				.groupBy("log.action")
				.orderBy("count", "DESC")
				.getRawMany();

			const actionCounts = raw.reduce((acc: Record<string, number>, row: any) => {
				acc[row.action] = parseInt(row.count);
				return acc;
			}, {});

			// Get recent activities
			const recentLogs = await repo.find({
				where: { ownerId },
				order: { createdAt: "DESC" },
				take: 10,
				select: ["storeId", "action", "createdAt", "userIp", "metadata"],
			});

			return res.json({
				actionCounts,
				recentActivities: recentLogs,
			});
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to retrieve audit summary";
			return res.status(500).json({ error: message });
		}
	};
}
