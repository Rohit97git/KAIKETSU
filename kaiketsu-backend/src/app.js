import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import env from "./config/env.js";
import errorHandler, { notFoundHandler } from "./middleware/errorHandler.middleware.js";
import { globalLimiter } from "./middleware/rateLimit.middleware.js";
import { httpLogger, requestContext } from "./middleware/requestContext.middleware.js";
import auditRoutes from "./modules/audit/audit.routes.js";
import authRoutes from "./modules/auth/auth.routes.js";
import companyRoutes from "./modules/companies/company.routes.js";
import departmentRoutes from "./modules/departments/department.routes.js";
import rbacRoutes from "./modules/rbac/rbac.routes.js";
import userRoutes from "./modules/users/user.routes.js";
import workRoutes from "./modules/work/work.routes.js";
import operationsRoutes from "./modules/operations/operations.routes.js";

const app = express();

app.set("trust proxy", env.trustProxy);
app.disable("x-powered-by");

// 1. Request id, logging and per-request context (must come first)
app.use(httpLogger);
app.use(requestContext);

// 2. Security
app.use(helmet());
app.use(
  cors({
    origin: env.corsOrigins,
    credentials: true, // the refresh-token cookie
    exposedHeaders: ["X-Request-Id", "RateLimit", "RateLimit-Policy"],
  }),
);
app.use(globalLimiter);

// 3. Body parsing, with size limits
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "100kb" }));
app.use(cookieParser());

// 4. Health: liveness (process is up) and readiness (can serve traffic)
app.get("/api/health", (req, res) => {
  res.status(200).json({ success: true, application: "KAIKETSU", environment: env.nodeEnv, timestamp: new Date() });
});
app.get("/api/ready", (req, res) => {
  const databaseUp = mongoose.connection.readyState === 1;
  res.status(databaseUp ? 200 : 503).json({ success: databaseUp, database: databaseUp ? "up" : "down" });
});

// 5. Modules
const api = express.Router();
api.use("/auth", authRoutes);
api.use("/users", userRoutes);
api.use("/work", workRoutes);
api.use("/operations", operationsRoutes);
api.use("/companies", companyRoutes);
api.use("/departments", departmentRoutes);
api.use("/audit-logs", auditRoutes);
api.use("/", rbacRoutes); // /roles and /permissions
app.use("/api/v1", api);

// 6. 404 and errors (must be registered last)
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
