import mongoose from 'mongoose';

export const CODE_PURPOSES = Object.freeze(['email_verification', 'password_reset']);

const verificationCodeSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    purpose: { type: String, enum: [...CODE_PURPOSES], required: true },
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0, min: 0 },
    usedAt: Date,
  },
  { timestamps: true }
);

verificationCodeSchema.index({ userId: 1, purpose: 1, createdAt: -1 });
// MongoDB deletes each record one day after it expires.
verificationCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 86400 });

export const VerificationCode = mongoose.model('VerificationCode', verificationCodeSchema);