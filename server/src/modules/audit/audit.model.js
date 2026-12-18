import mongoose from 'mongoose';
import { AUDIT_ACTIONS, AUDIT_TARGET_TYPES } from './audit.constants.js';

const REFUSAL = 'Audit records can be added but never changed or deleted.';

const auditLogSchema = new mongoose.Schema(
  {
    action: { type: String, required: true, enum: [...AUDIT_ACTIONS], immutable: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', immutable: true },
    actorRole: { type: String, immutable: true },
    targetType: { type: String, required: true, enum: [...AUDIT_TARGET_TYPES], immutable: true },
    targetId: { type: String, required: true, immutable: true },
    details: { type: mongoose.Schema.Types.Mixed, default: {}, immutable: true },
    ipHash: { type: String, immutable: true },
    at: { type: Date, default: () => new Date(), immutable: true },
  },
  { versionKey: false }
);

auditLogSchema.index({ targetType: 1, targetId: 1, at: -1 });
auditLogSchema.index({ actorId: 1, at: -1 });

// Append-only in our code (decision 96). The raw database driver can still bypass these.
auditLogSchema.pre('save', function () {
  if (!this.isNew) throw new Error(REFUSAL);
});

auditLogSchema.pre(
  [
    'updateOne',
    'updateMany',
    'findOneAndUpdate',
    'findOneAndReplace',
    'replaceOne',
    'deleteMany',
    'findOneAndDelete',
  ],
  function () {
    throw new Error(REFUSAL);
  }
);

auditLogSchema.pre('deleteOne', { document: true, query: true }, function () {
  throw new Error(REFUSAL);
});

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);