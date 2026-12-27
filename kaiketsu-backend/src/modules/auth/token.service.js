import jwt from "jsonwebtoken";
import env from "../../config/env.js";
import { getContext, setTenant } from "../../core/context.js";
import { generateToken, hashToken, randomId } from "../../core/crypto.js";
import { ErrorCodes, unauthorized } from "../../core/errors.js";
import { getLogger } from "../../core/logger.js";
import { UNSCOPED } from "../../core/plugins/tenant.plugin.js";
import Company from "../companies/company.model.js";
import User from "../users/user.model.js";
import auditService from "../audit/audit.service.js";
import { RefreshToken } from "./auth.models.js";

const ALGORITHM = "HS256";
const ISSUER = "kaiketsu-api";
const AUDIENCE = "kaiketsu-app";

// Access token claims: sub = user id, cid = company id, tv = tokenVersion.
const signAccessToken = (user, sid) =>
  jwt.sign({ cid: String(user.company), tv: user.tokenVersion, sid }, env.jwtSecret, {
    algorithm: ALGORITHM,
    expiresIn: env.jwtAccessExpiresIn,
    subject: String(user._id),
    issuer: ISSUER,
    audience: AUDIENCE,
  });

const verifyAccessToken = (token) =>
  jwt.verify(token, env.jwtSecret, { algorithms: [ALGORITHM], issuer: ISSUER, audience: AUDIENCE });

const issueRefreshToken = async (user, family = randomId()) => {
  const ctx = getContext() ?? {};
  const token = generateToken(48);
  const expiresAt = new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000);

  await RefreshToken.create({
    user: user._id,
    company: user.company,
    family,
    tokenHash: hashToken(token),
    tokenVersion: user.tokenVersion,
    expiresAt,
    createdByIp: ctx.ip,
    userAgent: ctx.userAgent,
  });

  return { token, expiresAt };
};

const issueSession = async (user) => {
  const family = randomId();
  return { accessToken: signAccessToken(user, family), refresh: await issueRefreshToken(user, family) };
};

const revokeFamily = (family, reason) =>
  RefreshToken.updateMany({ family, revokedAt: null }, { revokedAt: new Date(), revokedReason: reason });

const revokeAllForUser = (userId, reason) =>
  RefreshToken.updateMany({ user: userId, revokedAt: null }, { revokedAt: new Date(), revokedReason: reason });

const sessionExpired = () =>
  unauthorized("Your session has expired. Please log in again.", ErrorCodes.AUTH_REFRESH_INVALID);

// Exchanges a refresh token for a new access token AND a new refresh token.
// The old refresh token is revoked atomically, so it works exactly once.
const rotateRefreshToken = async (rawToken) => {
  if (!rawToken) throw sessionExpired();

  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const current = await RefreshToken.findOneAndUpdate(
    { tokenHash, revokedAt: null, expiresAt: { $gt: now } },
    { revokedAt: now, revokedReason: "rotated" },
  );

  if (!current) {
    const known = await RefreshToken.findOne({ tokenHash });
    if (known?.revokedReason === "rotated") {
      // A token that was already exchanged came back: it was copied. Kill the
      // whole session family so neither the thief nor the victim keeps it.
      await revokeFamily(known.family, "reuse_detected");
      getLogger().warn({ userId: known.user, family: known.family }, "Refresh token reuse detected");
      setTenant(known.company, known.user);
      await auditService.record({
        action: "auth.refresh_token.reuse_detected",
        entityType: "User",
        entityId: known.user,
        actor: known.user,
        metadata: { family: known.family },
      });
    }
    throw sessionExpired();
  }

  const user = await User.findById(current.user).select("+tokenVersion").setOptions(UNSCOPED);
  const company = user && (await Company.findById(user.company));
  if (
    !user ||
    user.status !== "Active" ||
    user.tokenVersion !== current.tokenVersion ||
    !company ||
    company.status !== "Active"
  ) {
    await revokeFamily(current.family, "account_changed");
    throw sessionExpired();
  }

  return {
    user,
    accessToken: signAccessToken(user, current.family),
    refresh: await issueRefreshToken(user, current.family),
  };
};

// Logout of one device: revokes that session's family. Unknown tokens are ignored.
const revokeByToken = async (rawToken, reason = "logout") => {
  if (!rawToken) return;
  const token = await RefreshToken.findOne({ tokenHash: hashToken(rawToken) });
  if (token) await revokeFamily(token.family, reason);
};

export default {
  signAccessToken,
  verifyAccessToken,
  issueSession,
  rotateRefreshToken,
  revokeByToken,
  revokeAllForUser,
};
