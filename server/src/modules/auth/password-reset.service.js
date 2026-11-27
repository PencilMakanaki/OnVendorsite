import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import { User } from '../users/user.model.js';
import { Session } from './session.model.js';
import { VerificationCode } from './verification-code.model.js';
import { LoginThrottle } from './login-throttle.model.js';
import { throttleKey } from './login-throttle.service.js';
import { hashPassword } from './password.service.js';
import {
  sendPasswordResetCodeEmail,
  sendPasswordChangedEmail,
} from '../notifications/notifications.service.js';

export const RESET_CODE_RULES = Object.freeze({
  length: 8,
  validMinutes: 15,
  maxAttempts: 5,
  resendCooldownSeconds: 60,
  maxPerHour: 5,
});

const PURPOSE = 'password_reset';

class NotReset extends Error {}

function generateCode() {
  return String(randomInt(0, 10 ** RESET_CODE_RULES.length)).padStart(RESET_CODE_RULES.length, '0');
}

// The purpose is part of the hash, so a code made for email verification can
// never match a reset code.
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

// Creates and emails a reset code, unless the cooldown or hourly limit applies.
async function sendResetCode(user) {
  const now = new Date();

  const latest = await VerificationCode.findOne({ userId: user._id, purpose: PURPOSE }).sort({
    createdAt: -1,
  });
  if (latest && now - latest.createdAt < RESET_CODE_RULES.resendCooldownSeconds * 1000) {
    return { sent: false, reason: 'cooldown' };
  }

  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const recent = await VerificationCode.countDocuments({
    userId: user._id,
    purpose: PURPOSE,
    createdAt: { $gte: hourAgo },
  });
  if (recent >= RESET_CODE_RULES.maxPerHour) return { sent: false, reason: 'hourly_limit' };

  const code = generateCode();
  await VerificationCode.create({
    userId: user._id,
    purpose: PURPOSE,
    codeHash: hashCode(user._id, code),
    expiresAt: new Date(now.getTime() + RESET_CODE_RULES.validMinutes * 60 * 1000),
  });

  await sendPasswordResetCodeEmail({
    to: user.email,
    firstName: user.firstName,
    code,
    validMinutes: RESET_CODE_RULES.validMinutes,
  });
  return { sent: true };
}

// Only active accounts get a code. Callers answer the same way either way.
export async function requestPasswordReset({ email }) {
  const user = await User.findOne({ email, status: 'active' });
  if (!user) return { sent: false, reason: 'not_eligible' };
  return sendResetCode(user);
}

// Every failure looks the same to the caller: { reset: false }.
export async function resetPassword({ email, code, password }) {
  const user = await User.findOne({ email });
  if (!user || user.status !== 'active') return { reset: false };

  const now = new Date();

  // Only the newest code counts.
  const latest = await VerificationCode.findOne({ userId: user._id, purpose: PURPOSE })
    .sort({ createdAt: -1 })
    .select('_id');
  if (!latest) return { reset: false };

  // Count the attempt BEFORE checking the code, in one atomic database step.
  const attempt = await VerificationCode.findOneAndUpdate(
    {
      _id: latest._id,
      usedAt: null,
      attempts: { $lt: RESET_CODE_RULES.maxAttempts },
      expiresAt: { $gt: now },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' }
  );
  if (!attempt) return { reset: false };

  if (!hashesMatch(attempt.codeHash, hashCode(user._id, code))) return { reset: false };

  // The code was right. Hash the new password only now, so wrong guesses stay cheap.
  const passwordHash = await hashPassword(password);

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const marked = await VerificationCode.updateOne(
        { _id: attempt._id, usedAt: null },
        { $set: { usedAt: now } },
        { session }
      );
      if (marked.modifiedCount !== 1) throw new NotReset();

      const changed = await User.updateOne(
        { _id: user._id, status: 'active' },
        { $set: { passwordHash, passwordChangedAt: now } },
        { session }
      );
      if (changed.modifiedCount !== 1) throw new NotReset();

      await Session.updateMany(
        { userId: user._id, revokedAt: null },
        { $set: { revokedAt: now, revokedReason: 'password_reset' } },
        { session }
      );
      await VerificationCode.updateMany(
        { userId: user._id, purpose: PURPOSE, usedAt: null },
        { $set: { usedAt: now } },
        { session }
      );
      await LoginThrottle.deleteOne({ key: throttleKey(user.email) }, { session });
    });
  } catch (error) {
    if (error instanceof NotReset) return { reset: false };
    throw error;
  } finally {
    await session.endSession();
  }

  // A failed notice email must never undo a completed reset.
  try {
    await sendPasswordChangedEmail({ to: user.email, firstName: user.firstName });
  } catch (error) {
    console.error('Password changed notice failed:', error.message);
  }

  return { reset: true };
}