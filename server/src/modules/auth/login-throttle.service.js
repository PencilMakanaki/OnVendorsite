import { createHmac } from 'node:crypto';
import { env } from '../../config/env.js';
import { User } from '../users/user.model.js';
import { LoginThrottle } from './login-throttle.model.js';
import {
  FREE_FAILURES,
  STEP_SECONDS,
  FAILURE_MEMORY_MS,
  ALERT_AFTER_FAILURES,
  ALERT_INTERVAL_MS,
} from './login-throttle.config.js';
import { sendFailedLoginAlertEmail } from '../notifications/notifications.service.js';

// Each kind of counter has its own namespace, so they never share a record.
function keyFor(namespace, id) {
  return createHmac('sha256', env.codeHmacSecret).update(`${namespace}:${id}`).digest('hex');
}

// Counts failed logins for one email. The email is never stored, only a keyed hash.
export function throttleKey(email) {
  return keyFor('login-throttle', email);
}

// Counts failed MFA codes for one account (decision 48).
export function mfaThrottleKey(userId) {
  return keyFor('mfa-throttle', String(userId));
}

// The wait, in seconds, after this many consecutive failures.
export function delaySecondsFor(failures, maxSeconds = env.loginMaxDelaySeconds) {
  if (failures <= FREE_FAILURES) return 0;
  return Math.min((failures - FREE_FAILURES) * STEP_SECONDS, maxSeconds);
}

function secondsUntil(date, now) {
  if (!date || date <= now) return 0;
  return Math.ceil((date.getTime() - now.getTime()) / 1000);
}

// Counts this attempt BEFORE anything is checked, in one atomic database step.
// Returns { allowed: true, failures, retryAfterSeconds } or { allowed: false, retryAfterSeconds }.
async function reserveAttempt(key, now) {
  const idleCutoff = new Date(now.getTime() - FAILURE_MEMORY_MS);
  const maxSeconds = env.loginMaxDelaySeconds;

  // The database does this arithmetic itself, so two requests can never both
  // read the same old count. It mirrors delaySecondsFor above.
  const update = [
    {
      $set: {
        failures: {
          $add: [
            {
              $cond: [
                { $lt: [{ $ifNull: ['$lastFailureAt', now] }, idleCutoff] },
                0,
                { $ifNull: ['$failures', 0] },
              ],
            },
            1,
          ],
        },
        lastFailureAt: now,
      },
    },
    {
      $set: {
        lockedUntil: {
          $cond: [
            { $gt: ['$failures', FREE_FAILURES] },
            {
              $add: [
                now,
                {
                  $multiply: [
                    {
                      $min: [
                        { $multiply: [{ $subtract: ['$failures', FREE_FAILURES] }, STEP_SECONDS] },
                        maxSeconds,
                      ],
                    },
                    1000,
                  ],
                },
              ],
            },
            null,
          ],
        },
      },
    },
    {
      $set: {
        expireAt: { $add: [{ $ifNull: ['$lockedUntil', now] }, FAILURE_MEMORY_MS] },
      },
    },
  ];

  for (let tries = 0; tries < 3; tries += 1) {
    try {
      // The filter only matches a counter that is not locked. If it is locked,
      // the upsert tries to insert a second record and the database refuses.
      const doc = await LoginThrottle.collection.findOneAndUpdate(
        { key, $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] },
        update,
        { upsert: true, returnDocument: 'after' }
      );
      return {
        allowed: true,
        failures: doc.failures,
        retryAfterSeconds: secondsUntil(doc.lockedUntil, now),
      };
    } catch (error) {
      if (error?.code !== 11000) throw error;

      const current = await LoginThrottle.collection.findOne({ key });
      if (current?.lockedUntil && current.lockedUntil > now) {
        return { allowed: false, retryAfterSeconds: secondsUntil(current.lockedUntil, now) };
      }
      // Another request created the record at the same moment. Try again.
    }
  }
  return { allowed: false, retryAfterSeconds: 1 };
}

export function reserveLoginAttempt(email, now = new Date()) {
  return reserveAttempt(throttleKey(email), now);
}

export function reserveMfaAttempt(userId, now = new Date()) {
  return reserveAttempt(mfaThrottleKey(userId), now);
}

export async function clearLoginThrottle(email) {
  await LoginThrottle.deleteOne({ key: throttleKey(email) });
}

export async function clearMfaThrottle(userId) {
  await LoginThrottle.deleteOne({ key: mfaThrottleKey(userId) });
}

// Warns the real owner after repeated failures, at most once an hour.
// Callers run this in the background so its time cannot reveal the account.
export async function sendFailedLoginAlertIfDue({ email, failures }) {
  if (failures < ALERT_AFTER_FAILURES) return;

  const user = await User.findOne({ email }).select('email firstName status');
  if (!user || ['suspended', 'deactivated'].includes(user.status)) return;

  const now = new Date();
  const claimed = await LoginThrottle.updateOne(
    {
      key: throttleKey(email),
      $or: [
        { lastAlertAt: null },
        { lastAlertAt: { $lt: new Date(now.getTime() - ALERT_INTERVAL_MS) } },
      ],
    },
    { $set: { lastAlertAt: now } }
  );
  if (claimed.modifiedCount !== 1) return;

  await sendFailedLoginAlertEmail({ to: user.email, firstName: user.firstName });
}