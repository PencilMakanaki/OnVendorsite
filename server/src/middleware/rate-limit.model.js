import mongoose from 'mongoose';

const rateLimitCounterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expireAt: { type: Date, required: true },
});

rateLimitCounterSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimitCounter = mongoose.model('RateLimitCounter', rateLimitCounterSchema);
