import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/product.schemas";
import {
  createOrderSchema,
  listOrdersQuerySchema,
  updateStatusSchema,
  cancelOrderSchema,
} from "../schemas/order.schemas";
import * as ctrl from "../controllers/order.controller";

const router = Router();
router.use(authenticate);

router.post("/", authorize("admin", "manager", "staff"), validate(createOrderSchema), ctrl.create);
router.get("/", validate(listOrdersQuerySchema, "query"), ctrl.list);
router.get("/:id", validate(idParamSchema, "params"), ctrl.getOne);

router.patch(
  "/:id/status",
  authorize("admin", "manager", "staff"),
  validate(idParamSchema, "params"),
  validate(updateStatusSchema),
  ctrl.updateStatus
);
router.post(
  "/:id/cancel",
  authorize("admin", "manager"),
  validate(idParamSchema, "params"),
  validate(cancelOrderSchema),
  ctrl.cancel
);

export default router;