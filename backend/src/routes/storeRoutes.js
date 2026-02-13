import { Router } from "express";
import { StoreController } from "../controllers/storeController";
const router = Router();
const controller = new StoreController();
router.post("/stores", controller.createStore);
router.get("/stores", controller.listStores);
router.get("/stores/:id", controller.getStore);
router.patch("/stores/:id", controller.updateStore);
router.delete("/stores/:id", controller.deleteStore);
export default router;
//# sourceMappingURL=storeRoutes.js.map