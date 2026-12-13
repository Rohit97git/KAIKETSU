import express from "express";
import { z } from "zod";
import { sendSuccess } from "../../core/response.js";
import { email, optionalText } from "../../core/validators.js";
import authenticate from "../../middleware/authenticate.middleware.js";
import { requirePermission } from "../../middleware/authorize.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import companyService from "./company.service.js";

const timezone = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Unknown timezone");

const updateCompanySchema = {
  body: z.object({
    version: z.number().int().min(0),
    companyName: z.string().trim().min(2).max(150).optional(),
    email: email.optional(),
    phone: optionalText(30),
    industry: optionalText(100),
    address: z
      .object({
        line1: optionalText(200),
        line2: optionalText(200),
        city: optionalText(100),
        state: optionalText(100),
        postalCode: optionalText(20),
        country: optionalText(100),
      })
      .optional(),
    settings: z
      .object({
        timezone: timezone.optional(),
        currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter ISO currency code").optional(),
        fiscalYearStartMonth: z.number().int().min(1).max(12).optional(),
        workingDays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
        dateFormat: z.enum(["DD-MM-YYYY", "MM-DD-YYYY", "YYYY-MM-DD"]).optional(),
      })
      .optional(),
  }),
};

const router = express.Router();
router.use(authenticate);

router.get("/me", requirePermission("company.read"), async (req, res) =>
  sendSuccess(res, { data: await companyService.getMyCompany() }),
);

router.patch("/me", requirePermission("company.update"), validate(updateCompanySchema), async (req, res) =>
  sendSuccess(res, { message: "Company updated", data: await companyService.updateMyCompany(req.valid.body) }),
);

export default router;
