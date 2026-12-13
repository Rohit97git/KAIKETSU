import { conflict, notFound } from "../../core/errors.js";
import { getTenantId } from "../../core/context.js";
import { withTransaction } from "../../core/transaction.js";
import auditService from "../audit/audit.service.js";
import Company from "./company.model.js";
import { toCompanyResponse } from "./company.mapper.js";

const snapshot = (company) => {
  const { companyName, email, phone, industry, address, settings } = company.toObject();
  return { companyName, email, phone, industry, address, settings };
};

// Company is the tenant itself: always load it by the current tenant id, never by a client-supplied id.
const findCurrentCompany = async () => {
  const company = await Company.findById(getTenantId());
  if (!company) throw notFound("Company not found");
  return company;
};

const getMyCompany = async () => toCompanyResponse(await findCurrentCompany());

const revisions = new Map();
const revisionKey = (company, version, fields) =>
  JSON.stringify([String(company._id), version, Object.keys(fields).sort()]);

function mergePolicy(current, patch) {
  const previous = current.toObject();
  const calendar = previous.workingDays.map(Number).filter(Boolean);
  return { ...previous, workingDays: calendar, ...patch };
}

const updateMyCompany = async ({ version, settings, address, ...fields }) =>
  withTransaction(async () => {
    const company = await findCurrentCompany();
    const key = revisionKey(company, version, { ...fields, ...address, ...settings });
    if (company.__v !== version) {
      if (revisions.get(key) === company.__v) return toCompanyResponse(company);
      throw conflict("Company settings were changed by someone else. Reload and try again.", "CONCURRENT_MODIFICATION");
    }

    const before = snapshot(company);
    company.set(fields);
    if (address) company.set("address", { ...company.address?.toObject?.(), ...address, city: address.state });
    if (settings) company.set("settings", mergePolicy(company.settings, settings));
    company.increment();
    await company.save();

    await auditService.record({
      action: "company.updated",
      entityType: "Company",
      entityId: company._id,
      before,
      after: snapshot(company),
    });
    if (revisions.size >= 128) revisions.delete(revisions.keys().next().value);
    revisions.set(key, company.__v);
    return toCompanyResponse(company);
  });

export default { getMyCompany, updateMyCompany };
