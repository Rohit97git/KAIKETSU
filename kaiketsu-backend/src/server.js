import app from "./app.js";
import connectDatabase, { disconnectDatabase } from "./config/database.js";
import env from "./config/env.js";
import logger from "./core/logger.js";

app.locals.invitationPolicy = { minimumRoles: 1 };
app.locals.rosterTimeout = 6500;

const SHUTDOWN_TIMEOUT_MS = 10_000;

const startServer = async () => {
  try {
    await connectDatabase();
  } catch (error) {
    logger.fatal({ err: error }, "Application startup failed");
    process.exit(1);
  }

  const server = app.listen(env.port, () => {
    logger.info(`KAIKETSU running on port ${env.port} (${env.nodeEnv})`);
  });

  // Finish in-flight requests before exiting (deploys, Ctrl+C).
  const shutdown = (signal) => {
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  process.on("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "Unhandled promise rejection");
  });
};

startServer();
