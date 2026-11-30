import { createHmac, randomInt } from 'node:crypto';
import { generateSecret, generateURI, verify } from 'otplib';
import { env } from '../../config/env.js';
import { User } from '../users/user.model.js';
import { ROLES_REQUIRING_MFA } from '../users/user.constants.js';
import { encryptSecret, decryptSecret } from './mfa-crypto.js';
import { verifyPassword } from './password.service.js';
import { reserveMfaAttempt, clearMfaThrottle } from './login-throttle.service.js';
import {
  completeSessionMfa,
  consumeMfaSessionAttempt,
  revokeOtherSessions,
  revokeSessionById,
} from './session.service.js';
import {
  MFA_ISSUER,
  TOTP_TOLERANCE_SECONDS,
  RECOVERY_CODE_COUNT,
  RECOVERY_CODE_GROUPS,
  RECOVERY_CODE_GROUP_LENGTH,
  RECOVERY_ALPHABET,
} from './mfa.config.js';
import {
  sendMfaEnabledEmail,
  sendMfaDisabledEmail,
  sendRecoveryCodeUsedEmail,
  sendRecoveryCodesRegeneratedEmail,
} from '../notifications/notifications.service.js';

const SECRET_FIELDS = '+mfaSecretEnc +mfaPendingSecretEnc +mfaLastTimeStep +mfaRecoveryCodeHashes';
const RECOVERY_LENGTH = RECOVERY_CODE_GROUPS * RECOVERY_CODE_GROUP_LENGTH;

// ---------- recovery codes ----------

export function generateRecoveryCodes() {
  const raws = new Set();
  while (raws.size < RECOVERY_CODE_COUNT) {
    let raw = '';
    for (let i = 0; i < RECOVERY_LENGTH; i += 1) {
      raw += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
    }
    raws.add(raw);
  }

  const group = new RegExp(`.{${RECOVERY_CODE_GROUP_LENGTH}}`, 'g');
  return [...raws].map((raw) => ({ raw, display: raw.match(group).join('-') }));
}

// Returns the plain 16 characters, or null if the input cannot be a recovery code.
export function normaliseRecoveryCode(input) {
  if (typeof input !== 'string' || input.length > 40) return null;
  const cleaned = input.toLowerCase().replace(/[\s-]/g, '');
  if (cleaned.length !== RECOVERY_LENGTH) return null;
  for (const character of cleaned) {
    if (!RECOVERY_ALPHABET.includes(character)) return null;
  }
  return cleaned;
}

export function hashRecoveryCode(userId, normalised) {
  return createHmac('sha256', env.codeHmacSecret)
    .update(`recovery:${userId}:${normalised}`)
    .digest('hex');
}

// ---------- shared helpers ----------

function loadWithSecrets(userId, { password = false } = {}) {
  return User.findById(userId).select(password ? `${SECRET_FIELDS} +passwordHash` : SECRET_FIELDS);
}

// otplib throws on malformed input and returns { valid: false } for wrong codes.
async function checkToken(secret, code, afterTimeStep) {
  const options = { secret, token: code, epochTolerance: TOTP_TOLERANCE_SECONDS };
  if (Number.isInteger(afterTimeStep)) options.afterTimeStep = afterTimeStep;

  try {
    const result = await verify(options);
    return result.valid ? { valid: true, timeStep: result.timeStep } : { valid: false };
  } catch {
    return { valid: false };
  }
}

// Checks a code against the stored secret and claims its time step in one atomic
// update, so the same code cannot be used twice, even at the same moment.
async function checkLiveCode(user, code) {
  let secret;
  try {
    secret = decryptSecret(user.mfaSecretEnc, user._id);
  } catch {
    return { valid: false };
  }

  const result = await checkToken(secret, code, user.mfaLastTimeStep);
  if (!result.valid) return result;

  const claimed = await User.updateOne(
    {
      _id: user._id,
      $or: [{ mfaLastTimeStep: null }, { mfaLastTimeStep: { $lt: result.timeStep } }],
    },
    { $set: { mfaLastTimeStep: result.timeStep } }
  );
  return claimed.modifiedCount === 1 ? result : { valid: false };
}

// Counts this attempt BEFORE anything is checked (decision 54).
async function gate(user, session) {
  const reserved = await reserveMfaAttempt(user._id);
  if (!reserved.allowed) {
    return { status: 'locked', retryAfterSeconds: reserved.retryAfterSeconds };
  }

  if (session.mfaStage === 'pending') {
    const counted = await consumeMfaSessionAttempt(session._id);
    if (!counted) {
      await revokeSessionById(session._id, 'mfa_attempts_exceeded');
      return { status: 'session_dead' };
    }
  }
  return { status: 'open', retryAfterSeconds: reserved.retryAfterSeconds };
}

function rejected(opened) {
  return { status: 'invalid', retryAfterSeconds: opened.retryAfterSeconds };
}

// A failed notice must never undo something that already happened.
async function notify(send, args) {
  try {
    await send(args);
  } catch (error) {
    console.error('MFA notice failed:', error.message);
  }
}

async function finishLogin(user, session) {
  await clearMfaThrottle(user._id);
  const done = await completeSessionMfa(session, user);
  if (!done) return { status: 'session_dead' };
  return { status: 'ok', user, ...done };
}

// ---------- setup and enabling ----------

export async function setupMfa({ user }) {
  const full = await loadWithSecrets(user._id);
  if (full.mfaEnabled) return { status: 'already_enabled' };

  const secret = generateSecret();
  const saved = await User.updateOne(
    { _id: full._id, mfaEnabled: { $ne: true } },
    { $set: { mfaPendingSecretEnc: encryptSecret(secret, full._id) } }
  );
  if (saved.modifiedCount !== 1) return { status: 'already_enabled' };

  return {
    status: 'ok',
    secret,
    secretDisplay: secret.match(/.{1,4}/g).join(' '),
    otpauthUri: generateURI({ issuer: MFA_ISSUER, label: full.email, secret }),
  };
}

export async function enableMfa({ user, session }, code) {
  const full = await loadWithSecrets(user._id);
  if (full.mfaEnabled) return { status: 'already_enabled' };
  if (!full.mfaPendingSecretEnc) return { status: 'setup_required' };

  const opened = await gate(full, session);
  if (opened.status !== 'open') return opened;

  let secret;
  try {
    secret = decryptSecret(full.mfaPendingSecretEnc, full._id);
  } catch {
    return { status: 'setup_required' };
  }

  const checked = await checkToken(secret, code);
  if (!checked.valid) return rejected(opened);

  const recovery = generateRecoveryCodes();
  const enabled = await User.updateOne(
    {
      _id: full._id,
      mfaEnabled: { $ne: true },
      mfaPendingSecretEnc: full.mfaPendingSecretEnc,
    },
    {
      $set: {
        mfaEnabled: true,
        mfaEnabledAt: new Date(),
        mfaSecretEnc: encryptSecret(secret, full._id),
        mfaLastTimeStep: checked.timeStep,
        mfaRecoveryCodeHashes: recovery.map((item) => hashRecoveryCode(full._id, item.raw)),
      },
      $unset: { mfaPendingSecretEnc: '' },
    }
  );
  if (enabled.modifiedCount !== 1) return rejected(opened);

  await clearMfaThrottle(full._id);
  await revokeOtherSessions(full._id, session._id, 'mfa_enabled');

  // A staff or admin account enrolling from a half-open session is now fully in.
  const completed = session.mfaStage === 'pending' ? await completeSessionMfa(session, full) : null;

  await notify(sendMfaEnabledEmail, { to: full.email, firstName: full.firstName });
  return {
    status: 'ok',
    user: full,
    completed,
    recoveryCodes: recovery.map((item) => item.display),
  };
}

// ---------- the second step at login ----------

export async function verifyMfaLogin({ user, session }, code) {
  if (session.mfaStage !== 'pending' || !user.mfaEnabled) return { status: 'not_applicable' };

  const opened = await gate(user, session);
  if (opened.status !== 'open') return opened;

  const full = await loadWithSecrets(user._id);
  const checked = await checkLiveCode(full, code);
  if (!checked.valid) return rejected(opened);

  return finishLogin(full, session);
}

export async function verifyRecoveryLogin({ user, session }, rawCode) {
  if (session.mfaStage !== 'pending' || !user.mfaEnabled) return { status: 'not_applicable' };

  const opened = await gate(user, session);
  if (opened.status !== 'open') return opened;

  const normalised = normaliseRecoveryCode(rawCode);
  if (!normalised) return rejected(opened);

  // Removing the hash is the check: only one request can ever remove it.
  const hash = hashRecoveryCode(user._id, normalised);
  const spent = await User.updateOne(
    { _id: user._id, mfaEnabled: true, mfaRecoveryCodeHashes: hash },
    { $pull: { mfaRecoveryCodeHashes: hash } }
  );
  if (spent.modifiedCount !== 1) return rejected(opened);

  const full = await loadWithSecrets(user._id);
  const result = await finishLogin(full, session);

  await notify(sendRecoveryCodeUsedEmail, {
    to: full.email,
    firstName: full.firstName,
    remaining: (full.mfaRecoveryCodeHashes ?? []).length,
  });
  return result;
}

// ---------- turning off and regenerating ----------

export async function disableMfa({ user, session }, { password, code }) {
  if (ROLES_REQUIRING_MFA.includes(user.role)) return { status: 'not_allowed' };

  const full = await loadWithSecrets(user._id, { password: true });
  if (!full.mfaEnabled) return { status: 'not_enabled' };

  const opened = await gate(full, session);
  if (opened.status !== 'open') return opened;

  if (!(await verifyPassword(password, full.passwordHash))) return rejected(opened);
  const checked = await checkLiveCode(full, code);
  if (!checked.valid) return rejected(opened);

  await User.updateOne(
    { _id: full._id },
    {
      $set: { mfaEnabled: false },
      $unset: {
        mfaEnabledAt: '',
        mfaSecretEnc: '',
        mfaPendingSecretEnc: '',
        mfaLastTimeStep: '',
        mfaRecoveryCodeHashes: '',
      },
    }
  );

  await clearMfaThrottle(full._id);
  await revokeOtherSessions(full._id, session._id, 'mfa_disabled');
  await notify(sendMfaDisabledEmail, { to: full.email, firstName: full.firstName });
  return { status: 'ok' };
}

export async function regenerateRecoveryCodes({ user, session }, { password, code }) {
  const full = await loadWithSecrets(user._id, { password: true });
  if (!full.mfaEnabled) return { status: 'not_enabled' };

  const opened = await gate(full, session);
  if (opened.status !== 'open') return opened;

  if (!(await verifyPassword(password, full.passwordHash))) return rejected(opened);
  const checked = await checkLiveCode(full, code);
  if (!checked.valid) return rejected(opened);

  const recovery = generateRecoveryCodes();
  await User.updateOne(
    { _id: full._id, mfaEnabled: true },
    { $set: { mfaRecoveryCodeHashes: recovery.map((item) => hashRecoveryCode(full._id, item.raw)) } }
  );

  await clearMfaThrottle(full._id);
  await notify(sendRecoveryCodesRegeneratedEmail, { to: full.email, firstName: full.firstName });
  return { status: 'ok', recoveryCodes: recovery.map((item) => item.display) };
}
// Confirms a current authenticator code for a sensitive action. The code is used
// up, like any other check. Returns { status: 'ok' } or a failure status.
export async function confirmMfaCode({ user, session }, code) {
  const full = await loadWithSecrets(user._id);
  if (!full.mfaEnabled) return { status: 'not_enabled' };

  const opened = await gate(full, session);
  if (opened.status !== 'open') return opened;

  const checked = await checkLiveCode(full, code);
  if (!checked.valid) return rejected(opened);

  await clearMfaThrottle(full._id);
  return { status: 'ok' };
}
