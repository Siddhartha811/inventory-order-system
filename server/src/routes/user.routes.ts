import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/product.schemas";
import { listUsersQuerySchema, updateUserSchema } from "../schemas/user.schemas";
import * as ctrl from "../controllers/user.controller";

const router = Router();
router.use(authenticate, authorize("admin"));

router.get("/", validate(listUsersQuerySchema, "query"), ctrl.list);
router.patch("/:id", validate(idParamSchema, "params"), validate(updateUserSchema), ctrl.update);

export default router;