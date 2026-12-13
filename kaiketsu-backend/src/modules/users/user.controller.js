import { sendCreated, sendSuccess } from "../../core/response.js";
import userService from "./user.service.js";

const list = async (req, res) => {
  const { items, meta } = await userService.listUsers(req.auth, req.scope, req.valid.query);
  sendSuccess(res, { data: items, meta });
};

const get = async (req, res) => {
  const user = await userService.getUser(req.auth, req.scope, req.valid.params.id);
  sendSuccess(res, { data: user });
};

const updateProfile = async (req, res) => {
  const user = await userService.updateProfile(req.auth, req.scope, req.valid.params.id, req.valid.body);
  sendSuccess(res, { message: "User updated", data: user });
};

const invite = async (req, res) => {
  const user = await userService.inviteUser(req.auth, req.valid.body);
  sendCreated(res, { message: "Invitation sent", data: user });
};

const resendInvite = async (req, res) => {
  await userService.resendInvite(req.auth, req.valid.params.id);
  sendSuccess(res, { message: "Invitation re-sent" });
};

const updateStatus = async (req, res) => {
  const user = await userService.updateStatus(req.auth, req.valid.params.id, req.valid.body.status);
  sendSuccess(res, { message: "User status updated", data: user });
};

const updateRoles = async (req, res) => {
  const user = await userService.updateRoles(req.auth, req.valid.params.id, req.valid.body.roleIds);
  sendSuccess(res, { message: "User roles updated", data: user });
};

const updateManager = async (req, res) => {
  const user = await userService.updateManager(req.auth, req.valid.params.id, req.valid.body.managerId);
  sendSuccess(res, { message: "Reporting manager updated", data: user });
};

const archive = async (req, res) => {
  await userService.archiveUser(req.auth, req.valid.params.id);
  sendSuccess(res, { message: "User archived" });
};

export default { list, get, updateProfile, invite, resendInvite, updateStatus, updateRoles, updateManager, archive };
