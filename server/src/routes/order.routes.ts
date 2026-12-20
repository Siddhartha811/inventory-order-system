import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/product.schemas";
import { createOrderSchema, listOrdersQuerySchema } from "../schemas/order.schemas";
import * as ctrl from "../controllers/order.controller";

const router = Router();
router.use(authenticate);

router.post("/", authorize("admin", "manager", "staff"), validate(createOrderSchema), ctrl.create);
router.get("/", validate(listOrdersQuerySchema, "query"), ctrl.list);
router.get("/:id", validate(idParamSchema, "params"), ctrl.getOne);

export default router;