import bcrypt from "bcryptjs";
import env from "../../config/env.js";
import { getContext, setTenant } from "../../core/context.js";
import { generateToken, hashToken } from "../../core/crypto.js";
import { AppError, ErrorCodes, badRequest, conflict, forbidden, unauthorized } from "../../core/errors.js";
import { sendMail } from "../../core/mailer.js";
import { buildSort, paginate } from "../../core/pagination.js";
import { UNSCOPED } from "../../core/plugins/tenant.plugin.js";
import { withTransaction } from "../../core/transaction.js";
import auditService from "../audit/audit.service.js";
import Company from "../companies/company.model.js";
import { toCompanyResponse } from "../companies/company.mapper.js";
import counterService from "../counters/counter.service.js";
import Counter from "../counters/counter.model.js";
import rbacService from "../rbac/rbac.service.js";
import Role from "../rbac/role.model.js";
import { resolvePermissions } from "../rbac/permissions.js";
import User from "../users/user.model.js";
import { toUserResponse } from "../users/user.mapper.js";
import { AUTH_TOKEN_TYPES, AuthToken, LoginHistory } from "./auth.models.js";
import tokenService from "./token.service.js";

const invalidCredentials = () =>
  unauthorized("Invalid email or password", ErrorCodes.AUTH_INVALID_CREDENTIALS);

const tokenExpiredOrUsed = () =>
  badRequest("This link is invalid or has expired", undefined, ErrorCodes.AUTH_TOKEN_EXPIRED_OR_USED);

// Comparing against a dummy hash when the email is unknown makes both failure
// paths take the same time, so response timing does not reveal which emails exist.
let dummyHash;
const getDummyHash = async () => (dummyHash ??= await bcrypt.hash("kaiketsu-timing-equaliser", env.bcryptRounds));

const recordLogin = ({ email, user, success, reason }) => {
  const ctx = getContext() ?? {};
  return LoginHistory.create({
    email,
    user: user?._id ?? null,
    company: user?.company ?? null,
    success,
    reason: reason ?? null,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
};

const loadAccess = async (user) => {
  const roles = await Role.find({ _id: { $in: user.roles } });
  return { roles, permissions: resolvePermissions(roles.flatMap((role) => role.permissions)) };
};

// ---------------------------------------------------------------------------
// Registration: company + system roles + first administrator, all or nothing.
// ---------------------------------------------------------------------------
const registerCompany = async (data) => {
  const [codeTaken, emailTaken] = await Promise.all([
    Company.exists({ companyCode: data.companyCode }),
    User.exists({ email: data.email }).setOptions({ ...UNSCOPED, withDeleted: true }),
  ]);
  if (codeTaken) throw conflict("Company code already exists");
  if (emailTaken) throw conflict("Email already exists");

  let companyId;
  try {
    return await withTransaction(async () => {
      const [company] = await Company.create([
        {
          companyName: data.companyName,
          companyCode: data.companyCode,
          email: data.companyEmail,
          phone: data.companyPhone,
          industry: data.industry,
        },
      ]);
      companyId = company._id;
      setTenant(company._id);

      const roles = await rbacService.seedSystemRoles();
      const admin = await User.create({
        employeeCode: await counterService.nextCode("employee"),
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        password: data.password,
        roles: [roles.ADMIN._id],
        status: "Active",
        passwordChangedAt: new Date(),
      });
      setTenant(company._id, admin._id);

      await auditService.record({
        action: "company.registered",
        entityType: "Company",
        entityId: company._id,
        after: { companyName: company.companyName, companyCode: company.companyCode, adminEmail: admin.email },
      });

      return {
        company: toCompanyResponse(company),
        user: toUserResponse(admin, { roles: [roles.ADMIN] }),
      };
    });
  } catch (error) {
    // With transactions everything is already rolled back and these are no-ops.
    // On a standalone MongoDB (no transactions) this undoes a half-finished registration.
    if (companyId) {
      const opts = UNSCOPED;
      await Promise.allSettled([
        User.deleteMany({ company: companyId }).setOptions({ ...opts, withDeleted: true }),
        Role.deleteMany({ company: companyId }).setOptions(opts),
        Counter.deleteMany({ company: companyId }).setOptions(opts),
        Company.deleteOne({ _id: companyId }),
      ]);
    }
    throw error;
  }
};

// ---------------------------------------------------------------------------
// Login with per-account lockout.
// ---------------------------------------------------------------------------
const login = async ({ email, password }) => {
  const user = await User.findOne({ email })
    .select("+password +tokenVersion +failedLoginAttempts +lockUntil")
    .setOptions(UNSCOPED);

  if (!user) {
    await bcrypt.compare(password, await getDummyHash());
    await recordLogin({ email, success: false, reason: "unknown_email" });
    throw invalidCredentials();
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    await recordLogin({ email, user, success: false, reason: "locked" });
    const minutes = Math.ceil((user.lockUntil - Date.now()) / 60000);
    throw new AppError(
      423,
      ErrorCodes.AUTH_ACCOUNT_LOCKED,
      `Too many failed login attempts. Try again in ${minutes} minute(s).`,
    );
  }

  if (!(await user.comparePassword(password))) {
    // Atomic increment: parallel guesses cannot slip past the limit.
    const updated = await User.findOneAndUpdate(
      { _id: user._id },
      { $inc: { failedLoginAttempts: 1 } },
      { returnDocument: "after", projection: { failedLoginAttempts: 1 } },
    ).setOptions(UNSCOPED);

    if (updated.failedLoginAttempts >= env.loginMaxAttempts) {
      await User.updateOne(
        { _id: user._id },
        { $set: { failedLoginAttempts: 0, lockUntil: new Date(Date.now() + env.loginLockMinutes * 60000) } },
      ).setOptions(UNSCOPED);
    }
    await recordLogin({ email, user, success: false, reason: "invalid_password" });
    throw invalidCredentials();
  }

  if (user.status !== "Active") {
    await recordLogin({ email, user, success: false, reason: `status_${user.status.toLowerCase()}` });
    throw forbidden("Your account is not active. Please contact your administrator.", ErrorCodes.AUTH_ACCOUNT_INACTIVE);
  }

  const company = await Company.findById(user.company);
  if (!company || company.status !== "Active") {
    await recordLogin({ email, user, success: false, reason: "company_inactive" });
    throw forbidden("Your company account is not active", ErrorCodes.AUTH_COMPANY_INACTIVE);
  }

  setTenant(user.company, user._id);
  user.lastLoginAt = new Date();
  await User.updateOne(
    { _id: user._id },
    { $set: { failedLoginAttempts: 0, lockUntil: null, lastLoginAt: user.lastLoginAt } },
  );
  await recordLogin({ email, user, success: true });

  const session = await tokenService.issueSession(user);
  const access = await loadAccess(user);

  return { ...session, user: toUserResponse(user, access) };
};

const refresh = async (rawToken) => {
  const { user, accessToken, refresh: newRefresh } = await tokenService.rotateRefreshToken(rawToken);
  setTenant(user.company, user._id);
  const access = await loadAccess(user);
  return { accessToken, refresh: newRefresh, user: toUserResponse(user, access) };
};

const logout = (rawToken) => tokenService.revokeByToken(rawToken, "logout");

// "Log out of all devices": invalidates every access and refresh token at once.
const logoutAll = async (auth) => {
  await withTransaction(async () => {
    await User.updateOne({ _id: auth.user._id }, { $inc: { tokenVersion: 1 } });
    await tokenService.revokeAllForUser(auth.user._id, "logout_all");
    await auditService.record({ action: "auth.logout_all", entityType: "User", entityId: auth.user._id });
  });
};

const me = (auth) => ({
  user: toUserResponse(auth.user, { roles: auth.roles, permissions: auth.permissions }),
  company: toCompanyResponse(auth.company),
});

// Sets a new password and revokes every existing session for the user.
const applyNewPassword = async (user, password) => {
  const history=[user.password,...(user.previousPasswords??[])].filter(Boolean).slice(0,4);
  for(const hash of history){
    if(await bcrypt.compare(password,hash)) throw badRequest("Choose a password different from your last four passwords.");
  }
  user.previousPasswords=history.slice(0,3);
  user.password = password;
  user.passwordChangedAt = new Date();
  user.tokenVersion += 1;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();
  await tokenService.revokeAllForUser(user._id, "password_changed");
};

// Other devices are logged out; this device gets a fresh session so the user stays signed in.
const changePassword = async (auth, { currentPassword, newPassword }) => {
    const user = await User.findById(auth.user._id).select("+password +tokenVersion +previousPasswords");
  if (!(await user.comparePassword(currentPassword))) {
    // 400, not 401: a 401 would make the frontend think the session expired.
    throw badRequest("Current password is incorrect", undefined, ErrorCodes.AUTH_WRONG_PASSWORD);
  }
  if (currentPassword === newPassword) {
    throw badRequest("New password must be different from the current password");
  }

  return withTransaction(async () => {
    await applyNewPassword(user, newPassword);
    await auditService.record({ action: "auth.password.changed", entityType: "User", entityId: user._id });
    return tokenService.issueSession(user);
  });
};

const createOneTimeToken = async (user, type, ttlMs) => {
  await AuthToken.deleteMany({ user: user._id, type, usedAt: null });
  const token = generateToken(32);
  await AuthToken.create({
    user: user._id,
    company: user.company,
    type,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + ttlMs),
  });
  return token;
};

// Consumes a one-time token atomically: two parallel requests cannot both use it.
const consumeOneTimeToken = async (rawToken, type) => {
  const now = new Date();
  const record = await AuthToken.findOneAndUpdate(
    { tokenHash: hashToken(rawToken), type, usedAt: null, expiresAt: { $gt: now } },
    { usedAt: now },
  );
  if (!record) throw tokenExpiredOrUsed();
  return record;
};

// Always answers the same way, whether or not the email exists.
const forgotPassword = async ({ email }) => {
  const user = await User.findOne({ email, status: "Active" }).setOptions(UNSCOPED);
  if (!user) return;

  const token = await createOneTimeToken(user, AUTH_TOKEN_TYPES.PASSWORD_RESET, env.passwordResetTtlMinutes * 60000);
  await sendMail({
    to: user.email,
    subject: "Reset your Kaiketsu password",
    text:
      `Hi ${user.firstName},\n\nReset your password using this link (valid for ${env.passwordResetTtlMinutes} minutes):\n` +
      `${env.frontendUrl}/reset-password?token=${token}\n\nIf you did not ask for this, ignore this email.`,
  });
};

const resetPassword = async ({ token, password }) =>
  withTransaction(async () => {
    const record = await consumeOneTimeToken(token, AUTH_TOKEN_TYPES.PASSWORD_RESET);
    const user = await User.findById(record.user).select("+password +tokenVersion +previousPasswords").setOptions(UNSCOPED);
    if (!user || user.status !== "Active") throw tokenExpiredOrUsed();

    setTenant(user.company, user._id);
    await applyNewPassword(user, password);
    await auditService.record({ action: "auth.password.reset", entityType: "User", entityId: user._id });
  });

const acceptInvite = async ({ token, password }) =>
  withTransaction(async () => {
    const record = await consumeOneTimeToken(token, AUTH_TOKEN_TYPES.INVITE);
    const user = await User.findById(record.user).select("+password +tokenVersion").setOptions(UNSCOPED);
    if (!user || user.status !== "Invited") throw tokenExpiredOrUsed();

    setTenant(user.company, user._id);
    user.status = "Active";
    user.password = password;
    user.passwordChangedAt = new Date();
    await user.save();
    await auditService.record({ action: "user.invite.accepted", entityType: "User", entityId: user._id });
  });

const loginHistory = (auth, query) =>
  paginate(
    LoginHistory,
    { user: auth.user._id },
    { page: query.page, limit: query.limit, sort: buildSort(query.sort, ["createdAt"]) },
    (entry) => ({
      success: entry.success,
      reason: entry.reason,
      ip: entry.ip,
      userAgent: entry.userAgent,
      createdAt: entry.createdAt,
    }),
  );

export default {
  registerCompany,
  login,
  refresh,
  logout,
  logoutAll,
  me,
  changePassword,
  forgotPassword,
  resetPassword,
  acceptInvite,
  loginHistory,
  createOneTimeToken,
};
