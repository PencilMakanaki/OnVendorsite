export const DEFAULT_RATE_LIMITS = Object.freeze({
  login: Object.freeze({ windowSeconds: 15 * 60, max: 60 }),
  register: Object.freeze({ windowSeconds: 60 * 60, max: 20 }),
  verifyEmail: Object.freeze({ windowSeconds: 15 * 60, max: 30 }),
  resendVerification: Object.freeze({ windowSeconds: 60 * 60, max: 10 }),
  forgotPassword: Object.freeze({ windowSeconds: 60 * 60, max: 10 }),
  resetPassword: Object.freeze({ windowSeconds: 15 * 60, max: 20 }),
  mfa: Object.freeze({ windowSeconds: 15 * 60, max: 30 }),
  invitationAccept: Object.freeze({ windowSeconds: 15 * 60, max: 20 }),
  documentUpload: Object.freeze({ windowSeconds: 15 * 60, max: 30 }),
  applicationSave: Object.freeze({ windowSeconds: 15 * 60, max: 120 }),
});

const MAX_SETTING_NAMES = Object.freeze({
  login: 'RATE_LIMIT_LOGIN_MAX',
  register: 'RATE_LIMIT_REGISTER_MAX',
  verifyEmail: 'RATE_LIMIT_VERIFY_EMAIL_MAX',
  resendVerification: 'RATE_LIMIT_RESEND_VERIFICATION_MAX',
  forgotPassword: 'RATE_LIMIT_FORGOT_PASSWORD_MAX',
  resetPassword: 'RATE_LIMIT_RESET_PASSWORD_MAX',
  mfa: 'RATE_LIMIT_MFA_MAX',
  invitationAccept: 'RATE_LIMIT_INVITATION_ACCEPT_MAX',
  documentUpload: 'RATE_LIMIT_DOCUMENT_UPLOAD_MAX',
  applicationSave: 'RATE_LIMIT_APPLICATION_SAVE_MAX',
});

export function parseRateLimits(source) {
  const limits = {};

  for (const [action, defaults] of Object.entries(DEFAULT_RATE_LIMITS)) {
    const name = MAX_SETTING_NAMES[action];
    const raw = source[name];

    if (raw === undefined || raw === '') {
      limits[action] = { ...defaults };
      continue;
    }

    const max = Number(raw);
    if (!Number.isInteger(max) || max < 1) {
      throw new Error(`${name} must be a whole number of at least 1.`);
    }
    limits[action] = { windowSeconds: defaults.windowSeconds, max };
  }

  return limits;
}