import { Request, Response } from "express";
import { MetricsService } from "../services/metricsService";

const metricsService = new MetricsService();

/**
 * Metrics Controller
 * Exposes observability endpoints for monitoring and dashboards
 */
export class MetricsController {
	private getUserId(req: Request): string | null {
		const headerValue = req.header("x-user-id");
		if (!headerValue || !headerValue.trim()) {
			return null;
		}
		return headerValue.trim();
	}

	/**
	 * GET /api/metrics
	 * Returns comprehensive metrics snapshot including:
	 * - Store counts by status and engine
	 * - Provisioning statistics (24h)
	 * - Quota rejection statistics
	 * - Recent activity
	 */
	getMetrics = async (_req: Request, res: Response) => {
		try {
			const metrics = await metricsService.getMetrics();
			return res.json(metrics);
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to retrieve metrics";
			return res.status(500).json({ error: message });
		}
	};

	/**
	 * GET /api/metrics/failures
	 * Returns detailed failure analysis including:
	 * - Total failure count
	 * - Failures grouped by reason
	 * - Recent failures with store details
	 */
	getFailures = async (_req: Request, res: Response) => {
		try {
			const failures = await metricsService.getFailureAnalysis();
			return res.json(failures);
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to retrieve failure analysis";
			return res.status(500).json({ error: message });
		}
	};

	/**
	 * GET /api/stores/:storeId/activity
	 * Returns activity log for a specific store
	 * Users can only access activity logs for their own stores
	 */
	getStoreActivity = async (req: Request, res: Response) => {
		const userId = this.getUserId(req);
		if (!userId) {
			return res.status(400).json({ error: "x-user-id header is required" });
		}

		const storeId = req.params.storeId as string;
		const { limit = "20" } = req.query as { limit?: string };

		try {
			// Verify ownership
			const storeRepo = (await (require("../config/database") as any).getDataSource()).getRepository(
				(await (require("../entities/Store") as any)).Store
			);
			const store = await storeRepo.findOne({ where: { id: storeId } });

			if (!store) {
				return res.status(404).json({ error: "Store not found" });
			}

			if (store.ownerId !== userId) {
				return res.status(403).json({ error: "Unauthorized: you do not own this store" });
			}

			const limitNum = Math.min(Math.max(1, parseInt(limit) || 20), 100);
			const activity = await metricsService.getStoreActivity(storeId, limitNum);

			return res.json({
				storeId,
				storeName: store.name,
				activity,
			});
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to retrieve store activity";
			return res.status(500).json({ error: message });
		}
	};
}
