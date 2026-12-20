import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { listAuditLogsQuerySchema } from "../schemas/audit.schemas";
import * as ctrl from "../controllers/audit.controller";

const router = Router();
router.use(authenticate, authorize("admin", "manager"));

router.get("/", validate(listAuditLogsQuerySchema, "query"), ctrl.list);

export default router;