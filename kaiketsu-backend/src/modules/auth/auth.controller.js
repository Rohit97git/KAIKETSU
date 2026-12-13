import env from "../../config/env.js";
import { sendCreated, sendSuccess } from "../../core/response.js";
import authService from "./auth.service.js";

// The refresh token lives in an httpOnly cookie: page JavaScript (and so any XSS)
// cannot read it, and it is only sent to the auth endpoints.
export const REFRESH_COOKIE = "kaiketsu_rt";
const REFRESH_COOKIE_PATH = "/api/v1/auth";

const cookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: "strict",
  path: REFRESH_COOKIE_PATH,
};

const setRefreshCookie = (res, refresh) =>
  res.cookie(REFRESH_COOKIE, refresh.token, { ...cookieOptions, expires: refresh.expiresAt });

const clearRefreshCookie = (res) => res.clearCookie(REFRESH_COOKIE, cookieOptions);

const sessionBody = ({ accessToken, user }) => ({
  accessToken,
  tokenType: "Bearer",
  expiresIn: env.jwtAccessExpiresIn,
  ...(user && { user }),
});

const register = async (req, res) => {
  const data = await authService.registerCompany(req.valid.body);
  sendCreated(res, { message: "Company registered successfully", data });
};

const login = async (req, res) => {
  const session = await authService.login(req.valid.body);
  setRefreshCookie(res, session.refresh);
  sendSuccess(res, { message: "Login successful", data: sessionBody(session) });
};

const refresh = async (req, res) => {
  try {
    const session = await authService.refresh(req.cookies?.[REFRESH_COOKIE]);
    setRefreshCookie(res, session.refresh);
    sendSuccess(res, { data: sessionBody(session) });
  } catch (error) {
    clearRefreshCookie(res);
    throw error;
  }
};

const logout = async (req, res) => {
  await authService.logout(req.cookies?.[REFRESH_COOKIE]);
  clearRefreshCookie(res);
  sendSuccess(res, { message: "Logged out" });
};

const logoutAll = async (req, res) => {
  await authService.logoutAll(req.auth);
  clearRefreshCookie(res);
  sendSuccess(res, { message: "Logged out of all devices" });
};

const me = (req, res) => sendSuccess(res, { data: authService.me(req.auth) });

const changePassword = async (req, res) => {
  const session = await authService.changePassword(req.auth, req.valid.body);
  setRefreshCookie(res, session.refresh);
  sendSuccess(res, {
    message: "Password changed. Other devices have been logged out.",
    data: sessionBody(session),
  });
};

const forgotPassword = async (req, res) => {
  await authService.forgotPassword(req.valid.body);
  sendSuccess(res, { message: "If an account exists for that email, a reset link has been sent." });
};

const resetPassword = async (req, res) => {
  await authService.resetPassword(req.valid.body);
  sendSuccess(res, { message: "Password reset. You can now log in." });
};

const acceptInvite = async (req, res) => {
  await authService.acceptInvite(req.valid.body);
  sendSuccess(res, { message: "Invitation accepted. You can now log in." });
};

const loginHistory = async (req, res) => {
  const { items, meta } = await authService.loginHistory(req.auth, req.valid.query);
  sendSuccess(res, { data: items, meta });
};

export default {
  register,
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
};
