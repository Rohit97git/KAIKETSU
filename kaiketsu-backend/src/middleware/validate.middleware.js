import { badRequest } from "../core/errors.js";

const PARTS = ["params", "query", "body"];

// validate({ body: schema, query: schema, params: schema })
//
// Parsed, typed values land in req.valid.{params,query,body}. Unknown body fields
// are stripped by Zod, which also blocks mass-assignment (e.g. sending "company"
// or "tokenVersion" in a request body). Controllers read only req.valid.
export const validate = (schemas) => (req, res, next) => {
  req.valid = {};
  const issues = [];

  for (const part of PARTS) {
    const schema = schemas[part];
    if (!schema) continue;

    const result = schema.safeParse(req[part] ?? {});
    if (result.success) {
      req.valid[part] = result.data;
    } else {
      for (const issue of result.error.issues) {
        issues.push({ location: part, path: issue.path.slice(1).join("."), message: issue.message });
      }
    }
  }

  if (issues.length > 0) {
    throw badRequest("Request validation failed", issues);
  }
  next();
};
