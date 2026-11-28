import { loginSchema } from './session.validators.js';
import { loginUser } from './login.service.js';
import { rotateSession, revokeByTokens, revokeAllForUser } from './session.service.js';
import {
  reserveLoginAttempt,
  clearLoginThrottle,
  sendFailedLoginAlertIfDue,
} from './login-throttle.service.js';
import { readTokens, setSessionCookies, clearSessionCookies } from './cookies.js';
import { csrfTokenFor } from './tokens.js';
import { toPublicUser } from '../users/user.presenter.js';
import { ROLES_REQUIRING_MFA } from '../users/user.constants.js';
import { validateBody } from '../../utils/validate.js';
import { failure } from '../../utils/api-response.js';

export function sessionData({ user, session }) {
  const data = {
    user: toPublicUser(user),
    portal: session.portal,
    csrfToken: csrfTokenFor(String(session._id)),
    accessExpiresAt: session.accessExpiresAt,
    absoluteExpiresAt: session.absoluteExpiresAt,
    mfa: {
      stage: session.mfaStage,
      enrolled: Boolean(user.mfaEnabled),
      required: ROLES_REQUIRING_MFA.includes(user.role),
    },
  };
  if (session.mfaStage === 'pending') data.mfa.deadline = session.mfaDeadline;
  return data;
}

export async function login(req, res) {
  const data = validateBody(loginSchema, req.body, res);
  if (!data) return;

  // Count this attempt first. A locked account is refused before any password work.
  const gate = await reserveLoginAttempt(data.email);
  if (!gate.allowed) {
    res.set('Retry-After', String(gate.retryAfterSeconds));
    return res.status(429).json({
      success: false,
      error: {
        code: 'TOO_MANY_ATTEMPTS',
        message: 'Too many failed attempts. Please wait before trying again.',
        retryAfterSeconds: gate.retryAfterSeconds,
      },
    });
  }

  const result = await loginUser({
    ...data,
    portal: req.portal,
    userAgent: req.get('user-agent'),
    ip: req.ip,
  });

  if (result.ok || result.reason === 'email_not_verified') {
    // The password was proven correct.
    await clearLoginThrottle(data.email);
  } else {
    // Runs in the background so its time cannot reveal whether the account exists.
    sendFailedLoginAlertIfDue({ email: data.email, failures: gate.failures }).catch((error) =>
      console.error('Failed-login alert failed:', error.message)
    );
  }

  if (!result.ok) {
    if (result.reason === 'email_not_verified') {
      return res
        .status(403)
        .json(failure('EMAIL_NOT_VERIFIED', 'Please verify your email address before logging in.'));
    }

    const error = { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' };
    if (gate.retryAfterSeconds > 0) {
      error.retryAfterSeconds = gate.retryAfterSeconds;
      res.set('Retry-After', String(gate.retryAfterSeconds));
    }
    return res.status(401).json({ success: false, error });
  }

  setSessionCookies(res, req.portal, result);
  res.status(200).json({ success: true, data: sessionData(result) });
}

export async function refresh(req, res) {
  const { refreshToken } = readTokens(req);
  const result = await rotateSession(refreshToken, req.portal);

  // Another request just refreshed this session. Its new cookies are already
  // in the browser, so nothing is cleared and nothing is revoked.
  if (result.status === 'retry') {
    return res
      .status(409)
      .json(failure('REFRESH_RETRY', 'The session was just refreshed. Retry the request.'));
  }

  if (result.status !== 'ok') {
    clearSessionCookies(res, req.portal);
    return res.status(401).json(failure('UNAUTHENTICATED', 'Please log in.'));
  }

  setSessionCookies(res, req.portal, result);
  res.status(200).json({ success: true, data: sessionData(result) });
}

export async function logout(req, res) {
  await revokeByTokens(readTokens(req));
  clearSessionCookies(res, req.portal);
  res.status(200).json({ success: true, data: { message: 'Logged out.' } });
}

export async function logoutAll(req, res) {
  await revokeAllForUser(req.auth.user._id, 'logout_all');
  clearSessionCookies(res, req.portal);
  res.status(200).json({ success: true, data: { message: 'Logged out of all sessions.' } });
}

export function getSession(req, res) {
  res.status(200).json({ success: true, data: sessionData(req.auth) });
}