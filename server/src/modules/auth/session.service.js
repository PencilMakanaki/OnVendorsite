import { User } from '../users/user.model.js';
import { Session } from './session.model.js';
import { generateToken, hashToken } from './tokens.js';
import {
  ACCESS_TOKEN_MINUTES,
  REFRESH_GRACE_SECONDS,
  MAX_RETIRED_TOKENS,
  SESSION_LIFETIMES,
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

export async function createSession({ user, portal, userAgent, ip }) {
  const now = new Date();
  const absoluteExpiresAt = new Date(now.getTime() + SESSION_LIFETIMES[user.role].absoluteSeconds * 1000);
  const accessToken = generateToken();
  const refreshToken = generateToken();

  const session = await Session.create({
    userId: user._id,
    portal,
    accessTokenHash: hashToken(accessToken),
    refreshTokenHash: hashToken(refreshToken),
    ...expiryDates(user.role, now, absoluteExpiresAt),
    absoluteExpiresAt,
    lastUsedAt: now,
    userAgent: clip(userAgent, 300),
    ip: clip(ip, 64),
  });

  return { session, accessToken, refreshToken };
}

// Returns { user, session } or null. Never says why it failed.
export async function authenticateAccess(accessToken, portal) {
  if (!usableToken(accessToken)) return null;

  const now = new Date();
  const session = await Session.findOne({ accessTokenHash: hashToken(accessToken) });
  if (!session || session.revokedAt || session.portal !== portal) return null;
  if (session.accessExpiresAt <= now || session.absoluteExpiresAt <= now) return null;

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