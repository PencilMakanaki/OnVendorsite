import mongoose from 'mongoose';

const loginThrottleSchema = new mongoose.Schema({
  // A keyed hash of the email, never the email itself.
  key: { type: String, required: true, unique: true },
  failures: { type: Number, default: 0 },
  lastFailureAt: Date,
  lockedUntil: Date,
  lastAlertAt: Date,
  // MongoDB deletes the record automatically after this time.
  expireAt: { type: Date, required: true },
});

loginThrottleSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

export const LoginThrottle = mongoose.model('LoginThrottle', loginThrottleSchema);
