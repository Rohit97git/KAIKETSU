import Company from "../modules/companies/company.model.js";
import User from "../modules/users/user.model.js";
import Role from "../modules/rbac/role.model.js";
import { resolvePermissions } from "../modules/rbac/permissions.js";
import tokenService from "../modules/auth/token.service.js";
import { RefreshToken } from "../modules/auth/auth.models.js";
import { setTenant } from "../core/context.js";
import { ErrorCodes, forbidden, unauthorized } from "../core/errors.js";
import { UNSCOPED } from "../core/plugins/tenant.plugin.js";

const invalidToken = () => unauthorized("Invalid or expired token", ErrorCodes.AUTH_TOKEN_INVALID);

// Verifies the access token, then re-checks the account on every request, so a
// deactivated user, a suspended company, or a bumped tokenVersion (password
// change, role change, "log out everywhere") takes effect immediately.
//
// On success: req.auth = { user, company, roles, permissions } and the request
// context carries the tenant, which switches on automatic company scoping.
const authenticate = async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    throw unauthorized();
  }

  let payload;
  try {
    payload = tokenService.verifyAccessToken(token);
  } catch {
    throw invalidToken();
  }

  // The tenant is not known yet: this is one of the few legitimate unscoped reads.
  const user = await User.findById(payload.sub).select("+tokenVersion").setOptions(UNSCOPED);
  if (
    !user ||
    user.status !== "Active" ||
    user.tokenVersion !== payload.tv ||
    String(user.company) !== payload.cid
  ) {
    throw invalidToken();
  }

  if (!payload.sid || !(await RefreshToken.exists({
    user: user._id, company: user.company, family: payload.sid, revokedAt: null, expiresAt: { $gt: new Date() }
  }))) throw invalidToken();
  const company = await Company.findById(user.company);
  if (!company || company.status !== "Active") {
    throw forbidden("Your company account is not active", ErrorCodes.AUTH_COMPANY_INACTIVE);
  }

  setTenant(user.company, user._id);

  const roles = await Role.find({ _id: { $in: user.roles } });
  req.auth = {
    family: payload.sid,
    user,
    company,
    roles,
    permissions: resolvePermissions(roles.flatMap((role) => role.permissions)),
  };
  next();
};

export default authenticate;
