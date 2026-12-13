import crypto from "node:crypto";

// Opaque random token for refresh, invite and password-reset links.
// Only the SHA-256 hash is stored, so a database leak does not leak usable tokens.
export const generateToken = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");

export const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

export const randomId = () => crypto.randomUUID();
