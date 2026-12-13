import { z } from "zod";
import { paginationQuery } from "../../core/pagination.js";
import { email, optionalText, password, personName, token } from "../../core/validators.js";

export const registerSchema = {
  body: z.object({
    companyName: z.string().trim().min(2).max(150),
    companyCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9-]{1,19}$/, "Company code must be 2-20 letters, digits or hyphens"),
    companyEmail: email.optional(),
    companyPhone: optionalText(30),
    industry: optionalText(100),
    firstName: personName,
    lastName: personName,
    email,
    password,
  }),
};

export const loginSchema = {
  // No password rules on login: only on setting one.
  body: z.object({ email, password: z.string().min(1, "Password is required").max(200) }),
};

export const changePasswordSchema = {
  body: z.object({ currentPassword: z.string().min(1).max(200), newPassword: password }),
};

export const forgotPasswordSchema = { body: z.object({ email }) };

export const tokenWithPasswordSchema = { body: z.object({ token, password }) };

export const loginHistorySchema = { query: z.object({ ...paginationQuery }) };
