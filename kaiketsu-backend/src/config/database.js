import mongoose from "mongoose";
import env from "./env.js";
import logger from "../core/logger.js";
import { detectTransactionSupport } from "../core/transaction.js";

// Reject query filters on fields that are not in the schema.
mongoose.set("strictQuery", true);

const connectDatabase = async (options = {}) => {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10_000, ...options });
  logger.info({ database: mongoose.connection.name }, "MongoDB connected");

  await detectTransactionSupport();

  // Build any indexes declared in the schemas that do not exist yet.
  await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()));
};

export const disconnectDatabase = () => mongoose.disconnect();

export default connectDatabase;
