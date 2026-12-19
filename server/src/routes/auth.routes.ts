import { Router } from "express";
import { validate } from "../middleware/validate";
import { authenticate, authorize } from "../middleware/auth";
import { loginSchema, registerSchema } from "../schemas/auth.schemas";
import { register, login, refresh, logout, me } from "../controllers/auth.controller";

const router = Router();

router.post("/login", validate(loginSchema), login);
router.post("/refresh", refresh);
router.post("/logout", logout);
router.get("/me", authenticate, me);
router.post("/register", authenticate, authorize("admin"), validate(registerSchema), register);

export default router;