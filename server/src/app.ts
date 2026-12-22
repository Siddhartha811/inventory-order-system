import express from "express";
import cors from "cors";
import { requestId } from "./middleware/requestId";
import helmet from "helmet";
import { env } from "./config/env";
import { notFound, errorHandler } from "./middleware/errorHandler";
import cookieParser from "cookie-parser";
import routes from "./routes";
import { apiLimiter } from "./middleware/rateLimit";


const app = express();
app.use(requestId);
app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

app.get("/api/v1/health", (_req, res) => {
  res.json({ success: true, data: { status: "ok" } });
});
app.use("/api", apiLimiter);
app.use("/api/v1", routes);

app.use(notFound);
app.use(errorHandler);

export default app;