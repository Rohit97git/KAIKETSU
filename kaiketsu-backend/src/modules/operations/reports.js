import { Entry } from "./operations.model.js";
import { preferences, definition, scope } from "./access.js";
import { catalog } from "./catalog.js";
import { AppError } from "../../core/errors.js";

export async function report(auth) {
  const prefs = await preferences(),
    queries = [];
  for (const key of catalog.keys()) {
    try {
      const spec = definition(auth, prefs, key);
      queries.push({ kind: key, ...scope(auth, spec) });
    } catch (error) {
      if (!(error instanceof AppError && [403, 404].includes(error.statusCode))) throw error;
    }
  }
  if (!queries.length) return [];
  const groups = await Entry.aggregate([
    { $match: { archived: false, $or: queries } },
    {
      $group: {
        _id: { kind: "$kind", state: "$state", currency: "$currency", flow: "$values.flow" },
        count: { $sum: 1 },
        amount: { $sum: "$totalMinor" },
        hours: { $sum: { $convert: { input: "$values.hours", to: "double", onError: 0, onNull: 0 } } },
        points: { $sum: { $convert: { input: "$values.points", to: "double", onError: 0, onNull: 0 } } },
      },
    },
    { $sort: { "_id.kind": 1, "_id.state": 1 } },
  ]);
  return groups.map(({ _id, count, amount, hours, points }) => ({ ..._id, count, amount, hours, points }));
}
