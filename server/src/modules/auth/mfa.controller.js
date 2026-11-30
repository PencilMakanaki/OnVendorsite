import { mfaCodeSchema, mfaRecoverySchema, mfaPasswordCodeSchema } from './mfa.validators.js';
import {
  setupMfa,
  enableMfa,
  verifyMfaLogin,
  verifyRecoveryLogin,
  disableMfa,
  regenerateRecoveryCodes,
} from './mfa.service.js';
import { setSessionCookies, clearSessionCookies } from './cookies.js';
import { sessionData } from './session.controller.js';
import { validateBody } from '../../utils/validate.js';
import { failure } from '../../utils/api-response.js';

export const CODE_FAILURE = { code: 'INVALID_MFA_CODE', message: 'The code is incorrect.' };
const PASSWORD_CODE_FAILURE = {
  code: 'VERIFICATION_FAILED',
  message: 'The password or code is incorrect.',
};

const CONFLICTS = {
  already_enabled: ['MFA_ALREADY_ENABLED', 'Two-step verification is already turned on.'],
  setup_required: ['MFA_SETUP_REQUIRED', 'Start two-step verification setup first.'],
  not_applicable: ['MFA_NOT_PENDING', 'This session does not need a verification code.'],
  not_enabled: ['MFA_NOT_ENABLED', 'Two-step verification is not turned on.'],
};

export function respondWithFailure(req, res, result, invalid) {
  if (result.status === 'locked') {
    res.set('Retry-After', String(result.retryAfterSeconds));
    return res.status(429).json({
      success: false,
      error: {
        code: 'TOO_MANY_ATTEMPTS',
        message: 'Too many failed attempts. Please wait before trying again.',
        retryAfterSeconds: result.retryAfterSeconds,
      },
    });
  }

  if (result.status === 'session_dead') {
    clearSessionCookies(res, req.portal);
    return res.status(401).json(failure('UNAUTHENTICATED', 'Please log in.'));
  }

  if (result.status === 'invalid') {
    const error = { ...invalid };
    if (result.retryAfterSeconds > 0) {
      error.retryAfterSeconds = result.retryAfterSeconds;
      res.set('Retry-After', String(result.retryAfterSeconds));
    }
    return res.status(400).json({ success: false, error });
  }

  if (result.status === 'not_allowed') {
    return res
      .status(403)
      .json(failure('MFA_REQUIRED_FOR_ROLE', 'Two-step verification cannot be turned off for this account.'));
  }

  const conflict = CONFLICTS[result.status];
  if (conflict) return res.status(409).json(failure(...conflict));

  return res.status(500).json(failure('INTERNAL_ERROR', 'Something went wrong.'));
}

function respondWithLogin(req, res, result) {
  setSessionCookies(res, req.portal, result);
  res
    .status(200)
    .json({ success: true, data: sessionData({ user: result.user, session: result.session }) });
}

export async function setup(req, res) {
  const result = await setupMfa(req.auth);
  if (result.status !== 'ok') return respondWithFailure(req, res, result, CODE_FAILURE);

  res.status(200).json({
    success: true,
    data: {
      secret: result.secret,
      secretDisplay: result.secretDisplay,
      otpauthUri: result.otpauthUri,
    },
  });
}

export async function enable(req, res) {
  const data = validateBody(mfaCodeSchema, req.body, res);
  if (!data) return;

  const result = await enableMfa(req.auth, data.code);
  if (result.status !== 'ok') return respondWithFailure(req, res, result, CODE_FAILURE);

  const body = {
    message: 'Two-step verification is on. Save your recovery codes now. They are shown only once.',
    recoveryCodes: result.recoveryCodes,
  };
  if (result.completed) {
    setSessionCookies(res, req.portal, result.completed);
    body.session = sessionData({ user: result.user, session: result.completed.session });
  }
  res.status(200).json({ success: true, data: body });
}

export async function verifyCode(req, res) {
  const data = validateBody(mfaCodeSchema, req.body, res);
  if (!data) return;

  const result = await verifyMfaLogin(req.auth, data.code);
  if (result.status !== 'ok') return respondWithFailure(req, res, result, CODE_FAILURE);
  respondWithLogin(req, res, result);
}

export async function useRecoveryCode(req, res) {
  const data = validateBody(mfaRecoverySchema, req.body, res);
  if (!data) return;

  const result = await verifyRecoveryLogin(req.auth, data.code);
  if (result.status !== 'ok') return respondWithFailure(req, res, result, CODE_FAILURE);
  respondWithLogin(req, res, result);
}

export async function disable(req, res) {
  const data = validateBody(mfaPasswordCodeSchema, req.body, res);
  if (!data) return;

  const result = await disableMfa(req.auth, data);
  if (result.status !== 'ok') return respondWithFailure(req, res, result, PASSWORD_CODE_FAILURE);
  res
    .status(200)
    .json({ success: true, data: { message: 'Two-step verification has been turned off.' } });
}

export async function regenerate(req, res) {
  const data = validateBody(mfaPasswordCodeSchema, req.body, res);
  if (!data) return;

  const result = await regenerateRecoveryCodes(req.auth, data);
  if (result.status !== 'ok') return respondWithFailure(req, res, result, PASSWORD_CODE_FAILURE);
  res.status(200).json({
    success: true,
    data: {
      message: 'Your old recovery codes no longer work. Save these now. They are shown only once.',
      recoveryCodes: result.recoveryCodes,
    },
  });
}