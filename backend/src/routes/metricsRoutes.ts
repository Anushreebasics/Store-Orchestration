import { Router } from "express";
import { MetricsController } from "../controllers/metricsController";

const router = Router();
const controller = new MetricsController();

/**
 * Metrics Routes
 * All routes are public (no authentication required for observability)
 * but store-specific activity logs require ownership verification
 */

// Global metrics endpoints
router.get("/metrics", controller.getMetrics);
router.get("/metrics/failures", controller.getFailures);

// Store-specific activity
router.get("/stores/:storeId/activity", controller.getStoreActivity);

export default router;
