import { User } from '../users/user.model.js';
import { Session } from './session.model.js';
import { generateToken, hashToken } from './tokens.js';
import {
  ACCESS_TOKEN_MINUTES,
  REFRESH_GRACE_SECONDS,
  MAX_RETIRED_TOKENS,
  SESSION_LIFETIMES,
  PENDING_MFA_MINUTES,
  MFA_SESSION_ATTEMPTS,
} from './session.config.js';
import { PORTAL_ROLE } from '../../config/portals.js';

const MAX_TOKEN_LENGTH = 200;

function usableToken(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_TOKEN_LENGTH;
}

function earlier(first, second) {
  return first.getTime() <= second.getTime() ? first : second;
}

function clip(value, max) {
  const text = String(value ?? '').slice(0, max);
  return text || undefined;
}

function expiryDates(role, now, absoluteExpiresAt) {
  const lifetime = SESSION_LIFETIMES[role];
  return {
    accessExpiresAt: earlier(new Date(now.getTime() + ACCESS_TOKEN_MINUTES * 60 * 1000), absoluteExpiresAt),
    idleExpiresAt: earlier(new Date(now.getTime() + lifetime.idleSeconds * 1000), absoluteExpiresAt),
  };
}

// The account must still be active and must belong on this portal.
function mayUsePortal(user, portal) {
  return Boolean(user) && user.status === 'active' && user.role === PORTAL_ROLE[portal];
}

// mfaStage 'pending' makes a half-open session: it expires after a few minutes,
// cannot be refreshed, and only works where a route explicitly allows it (decision 46).
export async function createSession({ user, portal, userAgent, ip, mfaStage = 'complete' }) {
  const now = new Date();
  const absoluteExpiresAt = new Date(now.getTime() + SESSION_LIFETIMES[user.role].absoluteSeconds * 1000);
  const pending = mfaStage === 'pending';
  const mfaDeadline = pending
    ? earlier(new Date(now.getTime() + PENDING_MFA_MINUTES * 60 * 1000), absoluteExpiresAt)
    : undefined;

  const dates = expiryDates(user.role, now, absoluteExpiresAt);
  if (pending) {
    dates.accessExpiresAt = earlier(dates.accessExpiresAt, mfaDeadline);
    dates.idleExpiresAt = earlier(dates.idleExpiresAt, mfaDeadline);
  }

  const accessToken = generateToken();
  const refreshToken = generateToken();

  const session = await Session.create({
    userId: user._id,
    portal,
    accessTokenHash: hashToken(accessToken),
    refreshTokenHash: hashToken(refreshToken),
    ...dates,
    absoluteExpiresAt,
    mfaStage,
    ...(pending ? { mfaDeadline } : {}),
    lastUsedAt: now,
    userAgent: clip(userAgent, 300),
    ip: clip(ip, 64),
  });

  return { session, accessToken, refreshToken };
}

// Returns { user, session } or null. Never says why it failed.
// A pending session is only accepted where allowPending is true.
export async function authenticateAccess(accessToken, portal, { allowPending = false } = {}) {
  if (!usableToken(accessToken)) return null;

  const now = new Date();
  const session = await Session.findOne({ accessTokenHash: hashToken(accessToken) });
  if (!session || session.revokedAt || session.portal !== portal) return null;
  if (session.accessExpiresAt <= now || session.absoluteExpiresAt <= now) return null;

  if (session.mfaStage === 'pending') {
    if (!allowPending || !session.mfaDeadline || session.mfaDeadline <= now) return null;
  }

  const user = await User.findById(session.userId);
  if (!mayUsePortal(user, portal)) return null;

  return { user, session };
}

// Returns { status: 'ok' | 'retry' | 'invalid', ... }.
export async function rotateSession(refreshToken, portal) {
  if (!usableToken(refreshToken)) return { status: 'invalid' };

  const now = new Date();
  const hash = hashToken(refreshToken);

  const current = await Session.findOne({ refreshTokenHash: hash });
  if (current) {
    if (
      current.revokedAt ||
      current.portal !== portal ||
      current.mfaStage === 'pending' ||
      current.idleExpiresAt <= now ||
      current.absoluteExpiresAt <= now
    ) {
      return { status: 'invalid' };
    }

    const user = await User.findById(current.userId);
    if (!mayUsePortal(user, portal)) return { status: 'invalid' };

    const accessToken = generateToken();
    const newRefreshToken = generateToken();

    // One atomic step: only one of several simultaneous requests can win.
    const updated = await Session.findOneAndUpdate(
      { _id: current._id, refreshTokenHash: hash, revokedAt: null },
      {
        $set: {
          accessTokenHash: hashToken(accessToken),
          refreshTokenHash: hashToken(newRefreshToken),
          lastUsedAt: now,
          ...expiryDates(user.role, now, current.absoluteExpiresAt),
        },
        $push: {
          retiredRefreshTokens: {
            $each: [{ hash, retiredAt: now }],
            $slice: -MAX_RETIRED_TOKENS,
          },
        },
      },
      { returnDocument: 'after' }
    );

    if (updated) return { status: 'ok', session: updated, user, accessToken, refreshToken: newRefreshToken };
    // Another request used this token a moment ago. Handle it as a retired token.
  }

  const stale = await Session.findOne({ 'retiredRefreshTokens.hash': hash });
  if (!stale || stale.revokedAt) return { status: 'invalid' };

  const retired = stale.retiredRefreshTokens;
  const entry = retired.find((item) => item.hash === hash);
  const isNewest = retired[retired.length - 1].hash === hash;

  if (isNewest && now.getTime() - entry.retiredAt.getTime() <= REFRESH_GRACE_SECONDS * 1000) {
    return { status: 'retry' };
  }

  await Session.updateOne(
    { _id: stale._id, revokedAt: null },
    { $set: { revokedAt: now, revokedReason: 'refresh_token_reuse' } }
  );
  return { status: 'invalid' };
}

// Turns a pending session into a complete one. Both tokens are replaced, so the
// pending tokens stop working, and the full lifetimes for the role apply.
// Returns { session, accessToken, refreshToken }, or null if the session is not
// pending, has expired or was revoked.
export async function completeSessionMfa(session, user) {
  const now = new Date();
  const accessToken = generateToken();
  const refreshToken = generateToken();

  const updated = await Session.findOneAndUpdate(
    {
      _id: session._id,
      mfaStage: 'pending',
      revokedAt: null,
      mfaDeadline: { $gt: now },
      absoluteExpiresAt: { $gt: now },
    },
    {
      $set: {
        mfaStage: 'complete',
        accessTokenHash: hashToken(accessToken),
        refreshTokenHash: hashToken(refreshToken),
        lastUsedAt: now,
        ...expiryDates(user.role, now, session.absoluteExpiresAt),
      },
      $unset: { mfaDeadline: '' },
    },
    { returnDocument: 'after' }
  );
  if (!updated) return null;

  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
  return { session: updated, accessToken, refreshToken };
}

// Counts one wrong-or-right code attempt on a pending session, in one atomic
// step. Returns the updated session, or null once the limit or the deadline
// has been reached.
export async function consumeMfaSessionAttempt(sessionId, now = new Date()) {
  return Session.findOneAndUpdate(
    {
      _id: sessionId,
      mfaStage: 'pending',
      revokedAt: null,
      mfaDeadline: { $gt: now },
      mfaAttempts: { $lt: MFA_SESSION_ATTEMPTS },
    },
    { $inc: { mfaAttempts: 1 } },
    { returnDocument: 'after' }
  );
}

export async function revokeByTokens({ accessToken, refreshToken }) {
  const conditions = [];
  if (usableToken(accessToken)) conditions.push({ accessTokenHash: hashToken(accessToken) });
  if (usableToken(refreshToken)) conditions.push({ refreshTokenHash: hashToken(refreshToken) });
  if (conditions.length === 0) return 0;

  const result = await Session.updateMany(
    { $or: conditions, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: 'logout' } }
  );
  return result.modifiedCount;
}

export async function revokeAllForUser(userId, reason) {
  const result = await Session.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } }
  );
  return result.modifiedCount;
}

// Revokes every live session of a user except one. Returns how many were revoked.
export async function revokeOtherSessions(userId, exceptSessionId, reason) {
  const result = await Session.updateMany(
    { userId, _id: { $ne: exceptSessionId }, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } }
  );
  return result.modifiedCount;
}

export async function revokeSessionById(sessionId, reason) {
  const result = await Session.updateOne(
    { _id: sessionId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } }
  );
  return result.modifiedCount;
}