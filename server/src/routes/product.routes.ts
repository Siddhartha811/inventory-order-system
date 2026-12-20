import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import {
  createProductSchema,
  updateProductSchema,
  idParamSchema,
  listProductsQuerySchema,
} from "../schemas/product.schemas";
import * as ctrl from "../controllers/product.controller";
import { stockAdjustmentSchema, listMovementsQuerySchema } from "../schemas/inventory.schemas";
import * as inventoryCtrl from "../controllers/inventory.controller";

const router = Router();
router.use(authenticate);

router.get("/", validate(listProductsQuerySchema, "query"), ctrl.list);
router.get("/:id", validate(idParamSchema, "params"), ctrl.getOne);

const canWrite = authorize("admin", "manager");
router.post("/", canWrite, validate(createProductSchema), ctrl.create);
router.patch("/:id", canWrite, validate(idParamSchema, "params"), validate(updateProductSchema), ctrl.update);
router.delete("/:id", canWrite, validate(idParamSchema, "params"), ctrl.archive);

router.post(
  "/:id/stock-adjustments",
  canWrite,
  validate(idParamSchema, "params"),
  validate(stockAdjustmentSchema),
  inventoryCtrl.adjust
);
router.get(
  "/:id/stock-movements",
  canWrite,
  validate(idParamSchema, "params"),
  validate(listMovementsQuerySchema, "query"),
  inventoryCtrl.movements
);

export default router;