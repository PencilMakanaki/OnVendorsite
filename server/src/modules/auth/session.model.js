import mongoose from 'mongoose';
import { PORTALS } from '../../config/portals.js';

const retiredTokenSchema = new mongoose.Schema(
  {
    hash: { type: String, required: true },
    retiredAt: { type: Date, required: true },
  },
  { _id: false }
);

const sessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    portal: { type: String, enum: [...PORTALS], required: true },
    accessTokenHash: { type: String, required: true, unique: true },
    accessExpiresAt: { type: Date, required: true },
    refreshTokenHash: { type: String, required: true, unique: true },
    retiredRefreshTokens: { type: [retiredTokenSchema], default: [] },
    idleExpiresAt: { type: Date, required: true },
    absoluteExpiresAt: { type: Date, required: true },

    // MFA stage (decision 46). A pending session works only on the MFA endpoints
    // and must be completed before mfaDeadline.
    mfaStage: { type: String, enum: ['complete', 'pending'], default: 'complete' },
    mfaDeadline: Date,
    mfaAttempts: { type: Number, default: 0, min: 0 },

    revokedAt: Date,
    revokedReason: String,
    lastUsedAt: Date,
    userAgent: String,
    ip: String,
  },
  { timestamps: true }
);

sessionSchema.index({ 'retiredRefreshTokens.hash': 1 });
// Records are deleted 30 days after the session could last no longer.
sessionSchema.index({ absoluteExpiresAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const Session = mongoose.model('Session', sessionSchema);