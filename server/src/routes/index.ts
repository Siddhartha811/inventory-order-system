import { Router } from "express";
import authRoutes from "./auth.routes";
import productRoutes from "./product.routes";
import auditRoutes from "./audit.routes";
import orderRoutes from "./order.routes";
import reportRoutes from "./report.routes";
import userRoutes from "./user.routes";

const router = Router();
router.use("/users", userRoutes);
router.use("/auth", authRoutes);
router.use("/products", productRoutes);
router.use("/audit-logs", auditRoutes);
router.use("/orders", orderRoutes);
router.use("/reports", reportRoutes);
export default router;