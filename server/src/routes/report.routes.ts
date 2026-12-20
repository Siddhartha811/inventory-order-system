import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import {
  rangeQuerySchema,
  salesSummaryQuerySchema,
  topProductsQuerySchema,
} from "../schemas/report.schemas";
import * as ctrl from "../controllers/report.controller";

const router = Router();
router.use(authenticate, authorize("admin", "manager"));

router.get("/sales-summary", validate(salesSummaryQuerySchema, "query"), ctrl.salesSummary);
router.get("/top-products", validate(topProductsQuerySchema, "query"), ctrl.topProducts);
router.get("/orders-by-status", validate(rangeQuerySchema, "query"), ctrl.ordersByStatus);
router.get("/low-stock", ctrl.lowStock);
router.get("/inventory-valuation", ctrl.inventoryValuation);

export default router;