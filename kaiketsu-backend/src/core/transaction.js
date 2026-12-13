import mongoose from "mongoose";
import logger from "./logger.js";

// With this on, every Mongoose operation inside connection.transaction() joins the
// transaction automatically: no need to pass `session` through every function.
mongoose.set("transactionAsyncLocalStorage", true);

let transactionsSupported = false;

// Transactions need a replica set (or sharded cluster). A standalone mongod has none.
export const detectTransactionSupport = async (connection = mongoose.connection) => {
  const hello = await connection.db.admin().command({ hello: 1 });
  transactionsSupported = Boolean(hello.setName) || hello.msg === "isdbgrid";
  if (!transactionsSupported) {
    logger.warn(
      "MongoDB is running standalone: multi-document transactions are DISABLED. " +
        "Run mongod as a single-node replica set to enable them (see README).",
    );
  }
  return transactionsSupported;
};

export const areTransactionsSupported = () => transactionsSupported;

// Runs fn inside a transaction when the server supports it.
// fn may be retried on transient errors, so do not send emails or other
// side effects from inside it: do those after withTransaction resolves.
export const withTransaction = async (fn) => {
  if (!transactionsSupported) {
    return fn();
  }
  return mongoose.connection.transaction(fn);
};
