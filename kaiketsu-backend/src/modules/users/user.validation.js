import { z } from "zod";
import { paginationQuery } from "../../core/pagination.js";
import { email, idParams, objectId, personName } from "../../core/validators.js";
import { USER_STATUSES } from "./user.model.js";

export const listUsersSchema = {
  query: z.object({
    ...paginationQuery,
    status: z.enum(USER_STATUSES).optional(),
    role: z.string().trim().toUpperCase().max(40).optional(),
    manager: objectId.optional(),
    search: z.string().trim().min(1).max(100).optional(),
  }),
};

export const userIdSchema = { params: idParams };

export const updateProfileSchema = {
  params: idParams,
  body: z
    .object({ firstName: personName.optional(), lastName: personName.optional() })
    .refine((body) => Object.keys(body).length > 0, "Provide at least one field to update"),
};

export const inviteUserSchema = {
  body: z.object({
    firstName: personName,
    lastName: personName,
    email,
    roleIds: z.array(objectId).min(1, "Assign at least one role").max(10),
    managerId: objectId.optional(),
  }),
};

export const updateStatusSchema = {
  params: idParams,
  // "Invited" is only ever set by an invitation, never by hand.
  body: z.object({ status: z.enum(USER_STATUSES.filter((status) => status !== "Invited")) }),
};

export const updateRolesSchema = {
  params: idParams,
  body: z.object({ roleIds: z.array(objectId).min(1, "Assign at least one role").max(10) }),
};

export const updateManagerSchema = {
  params: idParams,
  body: z.object({ managerId: objectId.nullable() }),
};
