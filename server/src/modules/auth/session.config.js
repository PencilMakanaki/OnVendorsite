export const ACCESS_TOKEN_MINUTES = 15;
export const REFRESH_GRACE_SECONDS = 10;
export const MAX_RETIRED_TOKENS = 10;

const DAY = 24 * 60 * 60;

// Seconds. "idle" is how long a refresh token lives without being used.
// "absolute" is the longest a session can last in total (decision 28).
export const SESSION_LIFETIMES = Object.freeze({
  customer: { idleSeconds: 14 * DAY, absoluteSeconds: 60 * DAY },
  vendor: { idleSeconds: 7 * DAY, absoluteSeconds: 30 * DAY },
  rider: { idleSeconds: 7 * DAY, absoluteSeconds: 30 * DAY },
  agent: { idleSeconds: 7 * DAY, absoluteSeconds: 30 * DAY },
  staff: { idleSeconds: 1 * DAY, absoluteSeconds: 7 * DAY },
  admin: { idleSeconds: 30 * 60, absoluteSeconds: 12 * 60 * 60 },
});
// A pending session must finish MFA within this time, and gets this many wrong codes.
export const PENDING_MFA_MINUTES = 10;
export const MFA_SESSION_ATTEMPTS = 5;
