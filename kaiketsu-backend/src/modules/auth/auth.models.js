import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

// These collections are looked up by token hash BEFORE the company is known
// (refresh, accept-invite, reset-password), so they are not tenant-scoped by the
// plugin. Every query on them must filter by tokenHash, user, or company explicitly.

// Refresh tokens rotate: each use revokes the token and issues a new one in the
// same `family`. Presenting a revoked token means it was stolen and replayed,
// so the whole family is revoked (reuse detection).
const refreshTokenSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: "User", required: true, index: true },
    company: { type: ObjectId, ref: "Company", required: true },
    family: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    tokenVersion: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, default: null },
    createdByIp: String,
    userAgent: String,
  },
  { timestamps: true },
);
// MongoDB deletes expired tokens automatically.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshToken = mongoose.model("RefreshToken", refreshTokenSchema);

export const AUTH_TOKEN_TYPES = Object.freeze({ INVITE: "invite", PASSWORD_RESET: "password_reset" });

// One-time tokens sent by email (invitations, password resets).
const authTokenSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: "User", required: true, index: true },
    company: { type: ObjectId, ref: "Company", required: true },
    type: { type: String, enum: Object.values(AUTH_TOKEN_TYPES), required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthToken = mongoose.model("AuthToken", authTokenSchema);

const LOGIN_HISTORY_RETENTION_DAYS = 180;

const loginHistorySchema = new mongoose.Schema(
  {
    email: { type: String, required: true },
    user: { type: ObjectId, ref: "User", default: null },
    company: { type: ObjectId, ref: "Company", default: null },
    success: { type: Boolean, required: true },
    reason: { type: String, default: null }, // e.g. "invalid_password", "locked"
    ip: String,
    userAgent: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
loginHistorySchema.index({ user: 1, createdAt: -1 });
loginHistorySchema.index({ company: 1, createdAt: -1 });
loginHistorySchema.index({ createdAt: 1 }, { expireAfterSeconds: LOGIN_HISTORY_RETENTION_DAYS * 24 * 60 * 60 });

export const LoginHistory = mongoose.model("LoginHistory", loginHistorySchema);
