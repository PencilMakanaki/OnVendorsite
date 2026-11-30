import mongoose from 'mongoose';
import { PERMISSIONS } from '../users/permissions.js';
import { ROLES_WITH_PERMISSIONS } from '../users/user.constants.js';
import { INVITABLE_ROLES } from './invitation.constants.js';

const invitationSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    role: { type: String, required: true, enum: [...INVITABLE_ROLES] },
    permissions: { type: [{ type: String, enum: [...PERMISSIONS] }], default: [] },
    // Only a SHA-256 hash of the token is stored, and it is hidden from queries.
    tokenHash: { type: String, required: true, unique: true, select: false },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    source: { type: String, required: true, enum: ['server_command', 'user'] },
    expiresAt: { type: Date, required: true },
    // True until the invitation is used or revoked. The unique index below lets
    // an email have only one live invitation at a time.
    live: { type: Boolean, default: true },
    usedAt: Date,
    revokedAt: Date,
  },
  { timestamps: true }
);

invitationSchema.path('permissions').validate(function (value) {
  return value.length === 0 || ROLES_WITH_PERMISSIONS.includes(this.role);
}, 'Only staff and admin invitations can carry permissions.');

invitationSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { live: true } });
// MongoDB deletes each record 90 days after it expires.
invitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const Invitation = mongoose.model('Invitation', invitationSchema);