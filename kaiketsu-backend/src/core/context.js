import { AsyncLocalStorage } from "node:async_hooks";

// One store per HTTP request. Everything that runs while handling the request
// (services, Mongoose hooks, the audit log) can read it without passing `req` around.
//
// Shape: { requestId, ip, userAgent, log, companyId, userId }
const storage = new AsyncLocalStorage();

export const runWithContext = (store, fn) => storage.run(store, fn);

export const getContext = () => storage.getStore();

// Called by the auth middleware once the user is verified, and by company
// registration once the new company exists.
export const setTenant = (companyId, userId) => {
  const store = storage.getStore();
  if (!store) {
    throw new Error("setTenant() called outside a request context");
  }
  store.companyId = companyId;
  if (userId !== undefined) {
    store.userId = userId;
  }
};

export const getTenantId = () => storage.getStore()?.companyId;

// For scripts and background jobs that act on one company outside an HTTP request.
export const runAsTenant = (companyId, fn, extra = {}) =>
  storage.run({ requestId: "system", companyId, ...extra }, fn);
