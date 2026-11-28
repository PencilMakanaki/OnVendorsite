import mongoose from 'mongoose';
import { ROLES, USER_STATUSES, ROLES_WITH_PERMISSIONS } from './user.constants.js';
import { PERMISSIONS } from './permissions.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+[1-9]\d{6,14}$/; // international format, e.g. +2348012345678

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_PATTERN, 'Email address is not valid.'],
    },
    phone: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      match: [PHONE_PATTERN, 'Phone number must be in international format, e.g. +2348012345678.'],
    },
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, required: true, enum: [...ROLES] },
    permissions: {
      type: [{ type: String, enum: [...PERMISSIONS] }],
      default: [],
    },
    status: { type: String, enum: [...USER_STATUSES], default: 'pending_verification' },
    emailVerifiedAt: Date,
    phoneVerifiedAt: Date,
    passwordChangedAt: Date,
    lastLoginAt: Date,
    termsAcceptedAt: Date,
    privacyAcceptedAt: Date,
    policyVersion: String,
    lastRegistrationNoticeAt: Date,

    // MFA (decisions 45 to 52). The secret fields are hidden unless asked for.
    mfaEnabled: { type: Boolean, default: false },
    mfaEnabledAt: Date,
    mfaSecretEnc: { type: String, select: false },
    mfaPendingSecretEnc: { type: String, select: false },
    mfaLastTimeStep: { type: Number, select: false },
    mfaRecoveryCodeHashes: { type: [String], select: false },
  },
  { timestamps: true }
);

userSchema.path('permissions').validate(function (value) {
  return value.length === 0 || ROLES_WITH_PERMISSIONS.includes(this.role);
}, 'Only staff and admin accounts can hold permissions.');

userSchema.set('toJSON', {
  transform(doc, ret) {
    delete ret.passwordHash;
    delete ret.mfaSecretEnc;
    delete ret.mfaPendingSecretEnc;
    delete ret.mfaLastTimeStep;
    delete ret.mfaRecoveryCodeHashes;
    delete ret.__v;
    return ret;
  },
});

export const User = mongoose.model('User', userSchema);