import mongoose from "mongoose";
import tenantPlugin from "../../core/plugins/tenant.plugin.js";

const counterSchema = new mongoose.Schema({
  key: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

counterSchema.plugin(tenantPlugin);
counterSchema.index({ company: 1, key: 1 }, { unique: true });

const Counter = mongoose.model("Counter", counterSchema);
export default Counter;
