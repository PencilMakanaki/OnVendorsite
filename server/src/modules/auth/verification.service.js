import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import { User } from '../users/user.model.js';
import { SELF_REGISTERED_ROLES } from '../users/user.constants.js';
import { VerificationCode } from './verification-code.model.js';
import { sendVerificationCodeEmail } from '../notifications/notifications.service.js';

export const CODE_RULES = Object.freeze({
  length: 6,
  validMinutes: 15,
  maxAttempts: 5,
  resendCooldownSeconds: 60,
  maxPerHour: 5,
});

const PURPOSE = 'email_verification';

function generateCode() {
  return String(randomInt(0, 10 ** CODE_RULES.length)).padStart(CODE_RULES.length, '0');
}

function hashCode(userId, code) {
  return createHmac('sha256', env.codeHmacSecret)
    .update(`${userId}:${PURPOSE}:${code}`)
    .digest('hex');
}

function hashesMatch(a, b) {
  const first = Buffer.from(a, 'hex');
  const second = Buffer.from(b, 'hex');
  return first.length === second.length && timingSafeEqual(first, second);
}

class NotVerified extends Error {}

// Creates and emails a new code, unless the cooldown or hourly limit applies.
// It never returns the code itself.
export async function sendEmailVerificationCode(user) {
  const now = new Date();

  const latest = await VerificationCode.findOne({ userId: user._id, purpose: PURPOSE }).sort({
    createdAt: -1,
  });
  if (latest && now - latest.createdAt < CODE_RULES.resendCooldownSeconds * 1000) {
    return { sent: false, reason: 'cooldown' };
  }

  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const recent = await VerificationCode.countDocuments({
    userId: user._id,
    purpose: PURPOSE,
    createdAt: { $gte: hourAgo },
  });
  if (recent >= CODE_RULES.maxPerHour) return { sent: false, reason: 'hourly_limit' };

  const code = generateCode();
  await VerificationCode.create({
    userId: user._id,
    purpose: PURPOSE,
    codeHash: hashCode(user._id, code),
    expiresAt: new Date(now.getTime() + CODE_RULES.validMinutes * 60 * 1000),
  });

  await sendVerificationCodeEmail({
    to: user.email,
    firstName: user.firstName,
    code,
    validMinutes: CODE_RULES.validMinutes,
  });
  return { sent: true };
}

// Only customers and vendors waiting for verification can be activated this way
// (decision 102). Admin, staff and agent accounts arrive by invitation and never use it.
export async function resendEmailVerification({ email }) {
  const user = await User.findOne({
    email,
    role: { $in: SELF_REGISTERED_ROLES },
    status: 'pending_verification',
    emailVerifiedAt: null,
  });
  if (!user) return { sent: false, reason: 'not_eligible' };
  return sendEmailVerificationCode(user);
}

// Every failure looks the same to the caller: { verified: false }.
export async function verifyEmailCode({ email, code }) {
  const user = await User.findOne({ email });
  if (
    !user ||
    !SELF_REGISTERED_ROLES.includes(user.role) ||
    user.status !== 'pending_verification' ||
    user.emailVerifiedAt
  ) {
    return { verified: false };
  }

  const now = new Date();

  // Only the newest code counts.
  const latest = await VerificationCode.findOne({ userId: user._id, purpose: PURPOSE })
    .sort({ createdAt: -1 })
    .select('_id');
  if (!latest) return { verified: false };

  // Count the attempt BEFORE checking the code, in one atomic database step.
  // Parallel guesses cannot get past the limit, because the database itself
  // refuses to increase the counter beyond it.
  const attempt = await VerificationCode.findOneAndUpdate(
    {
      _id: latest._id,
      usedAt: null,
      attempts: { $lt: CODE_RULES.maxAttempts },
      expiresAt: { $gt: now },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' }
  );
  if (!attempt) return { verified: false };

  if (!hashesMatch(attempt.codeHash, hashCode(user._id, code))) return { verified: false };

  // Mark the code used and activate the account together, or do neither.
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const marked = await VerificationCode.updateOne(
        { _id: attempt._id, usedAt: null },
        { $set: { usedAt: now } },
        { session }
      );
      if (marked.modifiedCount !== 1) throw new NotVerified();

      const activated = await User.updateOne(
        { _id: user._id, role: { $in: SELF_REGISTERED_ROLES }, status: 'pending_verification' },
        { $set: { status: 'active', emailVerifiedAt: now } },
        { session }
      );
      if (activated.modifiedCount !== 1) throw new NotVerified();
    });
    return { verified: true };
  } catch (error) {
    if (error instanceof NotVerified) return { verified: false };
    throw error;
  } finally {
    await session.endSession();
  }
}