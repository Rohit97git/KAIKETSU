import env from "../config/env.js";
import { getLogger } from "./logger.js";

// Placeholder transport until the Notifications module (Phase 4) adds real email
// delivery. In development the message is logged, so invite and reset links can be
// copied from the console. In tests it is kept in `outbox` for assertions.
export const outbox = [];

export const sendMail = async ({ to, subject, text }) => {
  if (env.isTest) {
    outbox.push({ to, subject, text });
    return;
  }

  if (env.isProduction) {
    // Never log mail bodies in production: they contain one-time tokens.
    getLogger().error({ to, subject }, "Email transport is not configured; message NOT sent");
    return;
  }

  getLogger().info({ to, subject }, `\n----- EMAIL (dev) -----\n${text}\n-----------------------`);
};
