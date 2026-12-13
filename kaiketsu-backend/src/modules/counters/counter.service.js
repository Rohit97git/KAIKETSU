import Counter from "./counter.model.js";

// Sequence formats per document type. Add invoices, tickets, etc. here as modules land.
const SEQUENCES = Object.freeze({
  employee: { prefix: "EMP-", pad: 4 },
});

// Atomic per-company sequence: concurrent requests never get the same number.
// Inside a transaction, a rolled-back caller also rolls back its increment.
const nextValue = async (key) => {
  const counter = await Counter.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  );
  return counter.seq;
};

const nextCode = async (sequence) => {
  const format = SEQUENCES[sequence];
  if (!format) throw new Error(`Unknown sequence "${sequence}"`);
  const value = await nextValue(sequence);
  return `${format.prefix}${String(value).padStart(format.pad, "0")}`;
};

export default { nextCode };
