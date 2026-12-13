export const toCompanyResponse = (company) => ({
  id: company._id,
  companyName: company.companyName,
  companyCode: company.companyCode,
  email: company.email ?? null,
  phone: company.phone ?? null,
  industry: company.industry ?? null,
  address: company.address ?? {},
  status: company.status,
  settings: company.settings,
  version: company.__v,
  createdAt: company.createdAt,
  updatedAt: company.updatedAt,
});
