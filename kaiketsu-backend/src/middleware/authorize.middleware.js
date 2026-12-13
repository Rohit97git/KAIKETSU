import { forbidden, unauthorized } from "../core/errors.js";

// requirePermission("users.read")
//
// Rejects with 403 unless one of the user's roles grants the permission. The
// widest granted scope ("own" | "team" | "company") is put on req.scope so the
// service can restrict WHICH records the user may touch.
export const requirePermission = (permission) => (req, res, next) => {
  if (!req.auth) {
    throw unauthorized();
  }

  const scope = req.auth.permissions[permission];
  if (!scope) {
    throw forbidden();
  }

  req.scope = scope;
  next();
};
