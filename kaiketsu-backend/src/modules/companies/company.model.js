import mongoose from "mongoose";

export const COMPANY_STATUSES = ["Active", "Inactive", "Suspended"];

// Company-wide policies that business logic reads (attendance, leave, payroll,
// finance), instead of hard-coding them.
const settingsSchema = new mongoose.Schema(
  {
    timezone: { type: String, default: "Asia/Kolkata" },
    currency: { type: String, default: "INR", uppercase: true, match: /^[A-Z]{3}$/ },
    // 1 = January. Indian companies usually use 4 (April-March).
    fiscalYearStartMonth: { type: Number, min: 1, max: 12, default: 4 },
    // 0 = Sunday ... 6 = Saturday.
    workingDays: {
      type: [Number],
      default: [1, 2, 3, 4, 5],
      validate: {
        validator: (days) => days.length > 0 && days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6),
        message: "workingDays must contain day numbers 0-6",
      },
    },
    dateFormat: { type: String, enum: ["DD-MM-YYYY", "MM-DD-YYYY", "YYYY-MM-DD"], default: "DD-MM-YYYY" },
  },
  { _id: false },
);

// The Company is the tenant itself, so it does not use the tenant plugin.
// Always look it up by the current tenant id.
const companySchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      required: [true, "Company name is required"],
      trim: true,
      maxlength: 150,
    },
    companyCode: {
      type: String,
      required: [true, "Company code is required"],
      unique: true,
      uppercase: true,
      trim: true,
      immutable: true,
    },
    email: { type: String, trim: true, lowercase: true, maxlength: 150 },
    phone: { type: String, trim: true, maxlength: 30 },
    industry: { type: String, trim: true, maxlength: 100 },
    address: {
      line1: { type: String, trim: true, maxlength: 200 },
      line2: { type: String, trim: true, maxlength: 200 },
      city: { type: String, trim: true, maxlength: 100 },
      state: { type: String, trim: true, maxlength: 100 },
      postalCode: { type: String, trim: true, maxlength: 20 },
      country: { type: String, trim: true, maxlength: 100 },
    },
    status: { type: String, enum: COMPANY_STATUSES, default: "Active" },
    settings: { type: settingsSchema, default: () => ({}) },
  },
  { timestamps: true, optimisticConcurrency: true },
);

const Company = mongoose.model("Company", companySchema);
export default Company;
