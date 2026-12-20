import { Router } from "express";
import authRoutes from "./auth.routes";
import productRoutes from "./product.routes";
import auditRoutes from "./audit.routes";

const router = Router();
router.use("/auth", authRoutes);
router.use("/products", productRoutes);
router.use("/audit-logs", auditRoutes);
export default router;