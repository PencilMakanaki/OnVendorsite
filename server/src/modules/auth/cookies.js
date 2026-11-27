import { env } from '../../config/env.js';

const ACCESS_PATH = '/api/v1';
const REFRESH_PATH = '/api/v1/auth';

// The portal is part of the name, so a browser can hold one session per portal.
export function cookieNames(portal) {
  return { access: `ovs_${portal}_access`, refresh: `ovs_${portal}_refresh` };
}

function baseOptions(path) {
  return { httpOnly: true, secure: env.cookieSecure, sameSite: 'lax', path };
}

export function readTokens(req) {
  const names = cookieNames(req.portal);
  return {
    accessToken: req.cookies?.[names.access],
    refreshToken: req.cookies?.[names.refresh],
  };
}

export function setSessionCookies(res, portal, { accessToken, refreshToken, session }) {
  const names = cookieNames(portal);
  const now = Date.now();
  res.cookie(names.access, accessToken, {
    ...baseOptions(ACCESS_PATH),
    maxAge: Math.max(0, session.accessExpiresAt.getTime() - now),
  });
  res.cookie(names.refresh, refreshToken, {
    ...baseOptions(REFRESH_PATH),
    maxAge: Math.max(0, session.idleExpiresAt.getTime() - now),
  });
}

export function clearSessionCookies(res, portal) {
  const names = cookieNames(portal);
  res.clearCookie(names.access, baseOptions(ACCESS_PATH));
  res.clearCookie(names.refresh, baseOptions(REFRESH_PATH));
}