import { Router } from "express";
import { StoreController } from "../controllers/storeController";
import { AuditLogController } from "../controllers/auditLogController";

const router = Router();
const storeController = new StoreController();
const auditLogController = new AuditLogController();

// Store endpoints
router.post("/stores", storeController.createStore);
router.get("/stores", storeController.listStores);
router.get("/stores/:id", storeController.getStore);
router.patch("/stores/:id", storeController.updateStore);
router.delete("/stores/:id", storeController.deleteStore);

// Audit log endpoints
router.get("/audit-logs", auditLogController.listUserAuditLogs);
router.get("/audit-logs/summary", auditLogController.getAuditSummary);
router.get("/stores/:storeId/audit-logs", auditLogController.listStoreAuditLogs);

export default router;
