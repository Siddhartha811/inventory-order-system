import { Router } from "express";
import { validate } from "../middleware/validate";
import { authenticate, authorize } from "../middleware/auth";
import { loginAccountLimiter, loginIpLimiter, passwordLimiter } from "../middleware/rateLimit";
import { changePasswordSchema, loginSchema, registerSchema } from "../schemas/auth.schemas";
import { register, login, refresh, logout, me, changePassword } from "../controllers/auth.controller";

const router = Router();

router.post("/login", loginIpLimiter, loginAccountLimiter, validate(loginSchema), login);
router.post("/refresh", refresh);
router.post("/logout", logout);
router.get("/me", authenticate, me);
router.post("/change-password", authenticate, passwordLimiter, validate(changePasswordSchema), changePassword);
router.post("/register", authenticate, authorize("admin"), validate(registerSchema), register);

export default router;