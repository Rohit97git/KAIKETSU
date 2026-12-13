import { z } from "zod";

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Must be a valid id");

export const idParams = z.object({ id: objectId });

export const email = z.string().trim().toLowerCase().pipe(z.email("Must be a valid email address").max(150));

export const personName = z.string().trim().min(1, "Required").max(50);

// bcrypt only uses the first 72 bytes of a password, so longer ones are refused
// rather than silently truncated.
export const password = z
  .string()
  .min(8, "Password must be at least 8 characters long")
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password is too long (max 72 bytes)")
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), "Password must contain a letter and a number");

export const optionalText = (max) => z.string().trim().max(max).optional();

export const token = z.string().trim().min(20).max(200);
