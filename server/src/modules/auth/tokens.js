import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';

// 32 random bytes, written as 43 URL-safe characters.
export function generateToken() {
  return randomBytes(32).toString('base64url');
}

// Only this hash is stored. A random 256-bit token needs no slow hash.
export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

// Derived from the session id and the server secret, so it is never stored.
export function csrfTokenFor(sessionId) {
  return createHmac('sha256', env.codeHmacSecret).update(`csrf:${sessionId}`).digest('base64url');
}

export function csrfMatches(sessionId, supplied) {
  if (typeof supplied !== 'string' || supplied.length === 0 || supplied.length > 200) return false;
  const expected = Buffer.from(csrfTokenFor(sessionId));
  const actual = Buffer.from(supplied);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}