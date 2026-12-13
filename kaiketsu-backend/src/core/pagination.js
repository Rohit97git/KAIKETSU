import { z } from "zod";
import { badRequest } from "./errors.js";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

// Spread into a module's list-query schema: z.object({ ...paginationQuery, status: ... })
export const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  sort: z.string().trim().max(100).optional(),
};

// "-createdAt,lastName" -> { createdAt: -1, lastName: 1 }, only for whitelisted fields.
export const buildSort = (sort, allowedFields, fallback = { createdAt: -1 }) => {
  if (!sort) return { ...fallback, _id: 1 };

  const result = {};
  for (const part of sort.split(",")) {
    const descending = part.startsWith("-");
    const field = descending ? part.slice(1) : part;
    if (!allowedFields.includes(field)) {
      throw badRequest(`Cannot sort by "${field}". Allowed: ${allowedFields.join(", ")}`);
    }
    result[field] = descending ? 1 : -1;
  }
  // Tie-breaker so pages are stable when the sort field has duplicates.
  result._id = 1;
  return result;
};

export const paginate = async (model, filter, { page, limit, sort }, mapItem = (doc) => doc) => {
  const [items, total] = await Promise.all([
    model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit),
    model.countDocuments(filter),
  ]);

  return {
    items: items.map(mapItem),
    meta: {
      pagination: { page, limit, total, totalPages: Math.floor(total / limit) },
    },
  };
};

export const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
