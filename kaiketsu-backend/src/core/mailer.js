import env from "../config/env.js";
import { getLogger } from "./logger.js";

// Mail delivery is opt-in. Tests always use the in-memory outbox.
import nodemailer from "nodemailer";
const transport =
  process.env.SMTP_URL && process.env.MAIL_FROM ? nodemailer.createTransport(process.env.SMTP_URL) : null;
export const outbox = [];

export const sendMail = async ({ to, subject, text }) => {
  if (env.isTest) {
    outbox.push({ to, subject, text });
    return;
  }

  if (transport) {
    await transport.sendMail({
      from: process.env.MAIL_FROM,
      to,
      subject,
      text,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    return;
  }
  if (env.isProduction) {
    // Never log mail bodies in production: they contain one-time tokens.
    getLogger().error({ to, subject }, "Email transport is not configured; message NOT sent");
    return;
  }

  getLogger().info({ to, subject }, `\n----- EMAIL (dev) -----\n${text}\n-----------------------`);
};
