import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { generate } from 'otplib';
import { createApp } from '../../app.js';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { DEFAULT_RATE_LIMITS } from '../../config/rate-limits.js';
import { getEmailProvider } from '../../providers/email/index.js';
import {
  MFA_ENABLED_SUBJECT,
  MFA_DISABLED_SUBJECT,
  RECOVERY_CODE_USED_SUBJECT,
  RECOVERY_CODES_REGENERATED_SUBJECT,
  PASSWORD_RESET_SUBJECT,
} from '../notifications/notifications.service.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from './session.model.js';
import { LoginThrottle } from './login-throttle.model.js';
import { VerificationCode } from './verification-code.model.js';
import { hashPassword } from './password.service.js';
import { mfaThrottleKey } from './login-throttle.service.js';
import { hashRecoveryCode, normaliseRecoveryCode } from './mfa.service.js';

const app = createApp();
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'a-long-test-password';

let passwordHash;
let counter = 0;

const asPortal = (portal) => ({ Origin: ORIGIN, 'X-Portal': portal });

async function makeUser(overrides = {}) {
  counter += 1;
  return User.create({
    email: `mfatest${counter}@example.com`,
    firstName: 'Test',
    lastName: 'Person',
    passwordHash,
    role: 'customer',
    status: 'active',
    ...overrides,
  });
}

function cookieValue(res, name) {
  const lines = res.headers['set-cookie'] ?? [];
  const line = lines.find((entry) => entry.startsWith(`${name}=`));
  return line ? line.split(';')[0].slice(name.length + 1) : undefined;
}

async function login(user, portal) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .set(asPortal(portal))
    .send({ email: user.email, password: PASSWORD });
  return {
    res,
    portal,
    access: cookieValue(res, `ovs_${portal}_access`),
    refresh: cookieValue(res, `ovs_${portal}_refresh`),
    csrf: res.body?.data?.csrfToken,
  };
}

const cookieHeader = (tokens) =>
  `ovs_${tokens.portal}_access=${tokens.access}; ovs_${tokens.portal}_refresh=${tokens.refresh}`;

function call(tokens, path, body = {}, options = {}) {
  const csrf = 'csrf' in options ? options.csrf : tokens.csrf;
  let req = request(app)
    .post(`/api/v1/auth/mfa/${path}`)
    .set(asPortal(tokens.portal))
    .set('Cookie', cookieHeader(tokens));
  if (csrf) req = req.set('X-CSRF-Token', csrf);
  return req.send(body);
}

const getSession = (tokens) =>
  request(app)
    .get('/api/v1/auth/session')
    .set(asPortal(tokens.portal))
    .set('Cookie', cookieHeader(tokens));

const logoutAll = (tokens) =>
  request(app)
    .post('/api/v1/auth/logout-all')
    .set(asPortal(tokens.portal))
    .set('Cookie', cookieHeader(tokens))
    .set('X-CSRF-Token', tokens.csrf);

const nowSeconds = () => Math.floor(Date.now() / 1000);
const codeAt = (secret, offset = 0) => generate({ secret, epoch: nowSeconds() + offset });

// A 6-digit code that is not valid at any nearby moment.
async function wrongCode(secret) {
  const valid = new Set([
    await codeAt(secret, -30),
    await codeAt(secret, 0),
    await codeAt(secret, 30),
  ]);
  for (let n = 100000; n < 1000000; n += 1) {
    if (!valid.has(String(n))) return String(n);
  }
  return '000000';
}

const resetStep = (userId) => User.updateOne({ _id: userId }, { $set: { mfaLastTimeStep: 0 } });
const expireMfaLock = (userId) =>
  LoginThrottle.updateOne(
    { key: mfaThrottleKey(userId) },
    { $set: { lockedUntil: new Date(Date.now() - 1000) } }
  );
const emailsTo = (address, subject) =>
  getEmailProvider().sent.filter((m) => m.to === address && m.subject === subject);
const withSecrets = (userId) =>
  User.findById(userId).select('+mfaSecretEnc +mfaPendingSecretEnc +mfaLastTimeStep +mfaRecoveryCodeHashes');
const pendingSessionOf = (user) => Session.findOne({ userId: user._id, mfaStage: 'pending' });

// Logs in, sets MFA up and turns it on. Returns the secret, the recovery codes
// and the tokens of the resulting complete session.
async function enrol(user, portal) {
  const pending = await login(user, portal);
  const setup = await call(pending, 'setup');
  const secret = setup.body.data.secret;
  const enabled = await call(pending, 'enable', { code: await codeAt(secret) });

  const tokens = enabled.body.data.session
    ? {
        portal,
        access: cookieValue(enabled, `ovs_${portal}_access`),
        refresh: cookieValue(enabled, `ovs_${portal}_refresh`),
        csrf: pending.csrf,
      }
    : pending;

  return { secret, recoveryCodes: enabled.body.data.recoveryCodes, tokens, enabled, setup };
}

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await User.syncIndexes();
  await Session.syncIndexes();
  await LoginThrottle.syncIndexes();
  await VerificationCode.syncIndexes();
  await RateLimitCounter.syncIndexes();
  passwordHash = await hashPassword(PASSWORD);
});

beforeEach(async () => {
  await User.deleteMany({});
  await Session.deleteMany({});
  await LoginThrottle.deleteMany({});
  await VerificationCode.deleteMany({});
  await RateLimitCounter.deleteMany({});
  getEmailProvider().clear();
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

describe('setting MFA up', () => {
  it('gives a pending staff session a secret and an authenticator link, stored only encrypted', async () => {
    const staff = await makeUser({ role: 'staff' });
    const tokens = await login(staff, 'staff');

    const res = await call(tokens, 'setup');
    expect(res.status).toBe(200);

    const { secret, secretDisplay, otpauthUri } = res.body.data;
    expect(secret).toMatch(/^[A-Za-z2-7]{16,}$/);
    expect(secretDisplay.replace(/\s/g, '')).toBe(secret);
    expect(otpauthUri.startsWith('otpauth://totp/')).toBe(true);
    expect(otpauthUri).toContain(encodeURIComponent(staff.email));
    expect(otpauthUri).toContain('issuer=OnVendorsite');

    const stored = await withSecrets(staff._id);
    expect(stored.mfaEnabled).toBe(false);
    expect(stored.mfaSecretEnc).toBeUndefined();
    expect(stored.mfaPendingSecretEnc.startsWith('v1:')).toBe(true);
    expect(stored.mfaPendingSecretEnc).not.toContain(secret);
  });

  it('needs a session and the security token', async () => {
    const none = await request(app)
      .post('/api/v1/auth/mfa/setup')
      .set(asPortal('staff'))
      .send({});
    expect(none.status).toBe(401);

    const staff = await makeUser({ role: 'staff' });
    const tokens = await login(staff, 'staff');
    const noCsrf = await call(tokens, 'setup', {}, { csrf: undefined });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe('CSRF_TOKEN_INVALID');
  });

  it('replaces an earlier unfinished setup', async () => {
    const staff = await makeUser({ role: 'staff' });
    const tokens = await login(staff, 'staff');

    const first = (await call(tokens, 'setup')).body.data.secret;
    const second = (await call(tokens, 'setup')).body.data.secret;
    expect(second).not.toBe(first);

    const old = await call(tokens, 'enable', { code: await codeAt(first) });
    expect(old.status).toBe(400);

    const fresh = await call(tokens, 'enable', { code: await codeAt(second) });
    expect(fresh.status).toBe(200);
  });

  it('is refused once MFA is on', async () => {
    const staff = await makeUser({ role: 'staff' });
    await enrol(staff, 'staff');

    const again = await login(staff, 'staff');
    const res = await call(again, 'setup');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MFA_ALREADY_ENABLED');
  });
});

describe('turning MFA on', () => {
  it('completes a staff enrolment with recovery codes and a full session', async () => {
    const staff = await makeUser({ role: 'staff' });
    const pending = await login(staff, 'staff');
    const secret = (await call(pending, 'setup')).body.data.secret;

    const res = await call(pending, 'enable', { code: await codeAt(secret) });
    expect(res.status).toBe(200);

    const codes = res.body.data.recoveryCodes;
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
    expect(res.body.data.session.mfa.stage).toBe('complete');

    const access = cookieValue(res, 'ovs_staff_access');
    expect(access).toBeTruthy();
    expect(access).not.toBe(pending.access);

    const stored = await withSecrets(staff._id);
    expect(stored.mfaEnabled).toBe(true);
    expect(stored.mfaEnabledAt).toBeInstanceOf(Date);
    expect(stored.mfaSecretEnc.startsWith('v1:')).toBe(true);
    expect(stored.mfaSecretEnc).not.toContain(secret);
    expect(stored.mfaPendingSecretEnc).toBeUndefined();
    expect(typeof stored.mfaLastTimeStep).toBe('number');
    expect(stored.mfaRecoveryCodeHashes).toHaveLength(10);
    for (const hash of stored.mfaRecoveryCodeHashes) expect(hash).toMatch(/^[0-9a-f]{64}$/);
    for (const code of codes) {
      expect(stored.mfaRecoveryCodeHashes).not.toContain(code);
      expect(stored.mfaRecoveryCodeHashes).not.toContain(code.replace(/-/g, ''));
    }
    expect(JSON.stringify(res.body)).not.toContain(stored.mfaSecretEnc);

    const done = { ...pending, access, refresh: cookieValue(res, 'ovs_staff_refresh') };
    expect((await getSession(pending)).status).toBe(401);
    const seen = await getSession(done);
    expect(seen.status).toBe(200);
    expect(seen.body.data.mfa.stage).toBe('complete');
    expect((await logoutAll(done)).status).toBe(200);
  });

  it('rejects a wrong code, counts the attempt and sets no cookies', async () => {
    const staff = await makeUser({ role: 'staff' });
    const pending = await login(staff, 'staff');
    const secret = (await call(pending, 'setup')).body.data.secret;

    const res = await call(pending, 'enable', { code: await wrongCode(secret) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_MFA_CODE');
    expect(res.headers['set-cookie']).toBeUndefined();

    expect((await User.findById(staff._id)).mfaEnabled).toBe(false);
    expect((await pendingSessionOf(staff)).mfaAttempts).toBe(1);
  });

  it('needs setup to be started first', async () => {
    const staff = await makeUser({ role: 'staff' });
    const pending = await login(staff, 'staff');

    const res = await call(pending, 'enable', { code: '123456' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MFA_SETUP_REQUIRED');
  });

  it('lets a customer opt in, keeps that session and ends the others', async () => {
    const customer = await makeUser();
    const other = await login(customer, 'storefront');
    const current = await login(customer, 'storefront');
    const secret = (await call(current, 'setup')).body.data.secret;

    const res = await call(current, 'enable', { code: await codeAt(secret) });
    expect(res.status).toBe(200);
    expect(res.body.data.recoveryCodes).toHaveLength(10);
    expect(res.body.data.session).toBeUndefined();
    expect(res.headers['set-cookie']).toBeUndefined();

    expect((await getSession(other)).status).toBe(401);
    expect((await getSession(current)).status).toBe(200);
    expect(await Session.countDocuments({ revokedReason: 'mfa_enabled' })).toBe(1);
  });

  it('emails the owner a notice that contains no secret or code', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { secret, recoveryCodes } = await enrol(staff, 'staff');

    const notices = emailsTo(staff.email, MFA_ENABLED_SUBJECT);
    expect(notices).toHaveLength(1);
    expect(notices[0].text).not.toContain(secret);
    for (const code of recoveryCodes) expect(notices[0].text).not.toContain(code);
  });

  it('rejects badly shaped requests without counting them', async () => {
    const staff = await makeUser({ role: 'staff' });
    const pending = await login(staff, 'staff');
    await call(pending, 'setup');

    const bad = [
      {},
      { code: '12345' },
      { code: 'abcdef' },
      { code: { $ne: null } },
      { code: '123456', extra: true },
    ];
    for (const body of bad) {
      const res = await call(pending, 'enable', body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect((await pendingSessionOf(staff)).mfaAttempts).toBe(0);
  });
});

describe('the second step at login', () => {
  it('finishes the login with a valid code and replaces the pending tokens', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { secret } = await enrol(staff, 'staff');
    const pending = await login(staff, 'staff');
    expect(pending.res.body.data.mfa).toMatchObject({ stage: 'pending', enrolled: true });

    const res = await call(pending, 'verify', { code: await codeAt(secret, 30) });
    expect(res.status).toBe(200);
    expect(res.body.data.mfa.stage).toBe('complete');

    const access = cookieValue(res, 'ovs_staff_access');
    expect(access).toBeTruthy();
    expect(access).not.toBe(pending.access);

    expect((await getSession(pending)).status).toBe(401);
    const done = { ...pending, access, refresh: cookieValue(res, 'ovs_staff_refresh') };
    expect((await getSession(done)).status).toBe(200);
    expect((await logoutAll(done)).status).toBe(200);

    const stored = await withSecrets(staff._id);
    expect(stored.mfaLastTimeStep).toBeGreaterThan(0);
    expect(stored.lastLoginAt).toBeInstanceOf(Date);
  });

  it('rejects a wrong code, counts it and leaves the session pending', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { secret } = await enrol(staff, 'staff');
    const pending = await login(staff, 'staff');

    const res = await call(pending, 'verify', { code: await wrongCode(secret) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_MFA_CODE');
    expect((await pendingSessionOf(staff)).mfaAttempts).toBe(1);

    const seen = await getSession(pending);
    expect(seen.status).toBe(200);
    expect(seen.body.data.mfa.stage).toBe('pending');
  });

  it('locks after three wrong codes, even for the right code, then recovers', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { secret } = await enrol(staff, 'staff');
    const pending = await login(staff, 'staff');
    const wrong = await wrongCode(secret);

    for (let n = 1; n <= 2; n += 1) {
      const res = await call(pending, 'verify', { code: wrong });
      expect(res.status).toBe(400);
      expect(res.headers['retry-after']).toBeUndefined();
    }

    const third = await call(pending, 'verify', { code: wrong });
    expect(third.status).toBe(400);
    expect(Number(third.headers['retry-after'])).toBeGreaterThanOrEqual(14);
    expect(Number(third.headers['retry-after'])).toBeLessThanOrEqual(15);

    const blocked = await call(pending, 'verify', { code: await codeAt(secret, 30) });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_ATTEMPTS');
    expect((await pendingSessionOf(staff)).mfaAttempts).toBe(3);

    await expireMfaLock(staff._id);
    const ok = await call(pending, 'verify', { code: await codeAt(secret, 30) });
    expect(ok.status).toBe(200);
  });

  it('ends the session after five wrong codes', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { secret } = await enrol(staff, 'staff');
    const pending = await login(staff, 'staff');
    const wrong = await wrongCode(secret);

    for (let n = 1; n <= 5; n += 1) {
      const res = await call(pending, 'verify', { code: wrong });
      expect(res.status).toBe(400);
      await expireMfaLock(staff._id);
    }

    const dead = await call(pending, 'verify', { code: await codeAt(secret, 30) });
    expect(dead.status).toBe(401);
    expect(dead.body.error.code).toBe('UNAUTHENTICATED');

    const stored = await pendingSessionOf(staff);
    expect(stored.revokedReason).toBe('mfa_attempts_exceeded');
    expect(stored.mfaAttempts).toBe(5);
  });

  it('refuses a code that was already used', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { secret } = await enrol(staff, 'staff');
    const code = await codeAt(secret, 30);

    const first = await call(await login(staff, 'staff'), 'verify', { code });
    expect(first.status).toBe(200);

    const replay = await call(await login(staff, 'staff'), 'verify', { code });
    expect(replay.status).toBe(400);
    expect(replay.body.error.code).toBe('INVALID_MFA_CODE');
  });

  it('accepts a code from a few seconds ago but not one from 70 seconds ago', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { secret } = await enrol(staff, 'staff');

    await resetStep(staff._id);
    const recent = await call(await login(staff, 'staff'), 'verify', {
      code: await codeAt(secret, -25),
    });
    expect(recent.status).toBe(200);

    await resetStep(staff._id);
    const old = await call(await login(staff, 'staff'), 'verify', {
      code: await codeAt(secret, -70),
    });
    expect(old.status).toBe(400);
  });

  it('lets only one of two simultaneous uses of the same code win', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { secret } = await enrol(staff, 'staff');
    const first = await login(staff, 'staff');
    const second = await login(staff, 'staff');
    const code = await codeAt(secret, 30);

    const results = await Promise.all([
      call(first, 'verify', { code }),
      call(second, 'verify', { code }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 400]);
  });

  it('cannot be beaten by many guesses at the same moment', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { secret } = await enrol(staff, 'staff');
    const pending = await login(staff, 'staff');
    const wrong = await wrongCode(secret);

    const results = await Promise.all(
      Array.from({ length: 10 }, () => call(pending, 'verify', { code: wrong }))
    );

    const statuses = results.map((result) => result.status);
    expect(statuses.filter((status) => status === 400)).toHaveLength(3);
    expect(statuses.filter((status) => status === 429)).toHaveLength(7);
    expect((await pendingSessionOf(staff)).mfaAttempts).toBe(3);
  });

  it('refuses an expired pending session', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { secret } = await enrol(staff, 'staff');
    const pending = await login(staff, 'staff');
    await Session.updateOne(
      { userId: staff._id, mfaStage: 'pending' },
      { $set: { mfaDeadline: new Date(Date.now() - 1000) } }
    );

    const res = await call(pending, 'verify', { code: await codeAt(secret, 30) });
    expect(res.status).toBe(401);
  });

  it('is refused on a session that is already complete', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { secret, tokens } = await enrol(staff, 'staff');

    const res = await call(tokens, 'verify', { code: await codeAt(secret, 30) });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MFA_NOT_PENDING');
  });

  it('is refused for a staff account that has not enrolled yet', async () => {
    const staff = await makeUser({ role: 'staff' });
    const pending = await login(staff, 'staff');

    const res = await call(pending, 'verify', { code: '123456' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MFA_NOT_PENDING');
  });
});

describe('recovery codes', () => {
  it('log in once each, in any letter case and with or without dashes', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { recoveryCodes } = await enrol(staff, 'staff');
    const typed = recoveryCodes[0].toUpperCase().replace(/-/g, '');

    const res = await call(await login(staff, 'staff'), 'recovery', { code: typed });
    expect(res.status).toBe(200);
    expect(res.body.data.mfa.stage).toBe('complete');

    const stored = await withSecrets(staff._id);
    expect(stored.mfaRecoveryCodeHashes).toHaveLength(9);
    expect(stored.mfaRecoveryCodeHashes).not.toContain(
      hashRecoveryCode(staff._id, normaliseRecoveryCode(recoveryCodes[0]))
    );

    const replay = await call(await login(staff, 'staff'), 'recovery', { code: recoveryCodes[0] });
    expect(replay.status).toBe(400);

    const notices = emailsTo(staff.email, RECOVERY_CODE_USED_SUBJECT);
    expect(notices).toHaveLength(1);
    expect(notices[0].text).toContain('9 recovery codes left');
    for (const code of recoveryCodes) expect(notices[0].text).not.toContain(code);
  });

  it('reject wrong and malformed codes, and count them', async () => {
    const staff = await makeUser({ role: 'staff' });
    await enrol(staff, 'staff');
    const pending = await login(staff, 'staff');

    for (const code of ['aaaa-aaaa-aaaa-aaaa', 'short', '!!!!-????-####-@@@@']) {
      const res = await call(pending, 'recovery', { code });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_MFA_CODE');
    }

    expect((await pendingSessionOf(staff)).mfaAttempts).toBe(3);
    expect((await withSecrets(staff._id)).mfaRecoveryCodeHashes).toHaveLength(10);
  });
});

describe('turning MFA off and replacing recovery codes', () => {
  it('lets a customer turn MFA off with the password and a current code', async () => {
    const customer = await makeUser();
    const { secret, tokens } = await enrol(customer, 'storefront');
    await login(customer, 'storefront');

    const res = await call(tokens, 'disable', {
      password: PASSWORD,
      code: await codeAt(secret, 30),
    });
    expect(res.status).toBe(200);

    const stored = await withSecrets(customer._id);
    expect(stored.mfaEnabled).toBe(false);
    expect(stored.mfaEnabledAt).toBeUndefined();
    expect(stored.mfaSecretEnc).toBeUndefined();
    expect(stored.mfaPendingSecretEnc).toBeUndefined();
    expect(stored.mfaLastTimeStep).toBeUndefined();
    const raw = await User.collection.findOne({ _id: customer._id });
    expect(raw.mfaRecoveryCodeHashes).toBeUndefined();
    expect(raw.mfaSecretEnc).toBeUndefined();
    expect(raw.mfaLastTimeStep).toBeUndefined();

    expect(await Session.countDocuments({ revokedReason: 'mfa_disabled' })).toBe(1);
    expect((await getSession(tokens)).status).toBe(200);
    expect(emailsTo(customer.email, MFA_DISABLED_SUBJECT)).toHaveLength(1);

    const next = await login(customer, 'storefront');
    expect(next.res.body.data.mfa.stage).toBe('complete');
  });

  it('never lets staff or admin turn their own MFA off', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { secret, tokens } = await enrol(staff, 'staff');

    const res = await call(tokens, 'disable', {
      password: PASSWORD,
      code: await codeAt(secret, 30),
    });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('MFA_REQUIRED_FOR_ROLE');
    expect((await User.findById(staff._id)).mfaEnabled).toBe(true);
  });

  it('needs both the right password and a right code, and a wrong password does not use up the code', async () => {
    const customer = await makeUser();
    const { secret, tokens } = await enrol(customer, 'storefront');
    const code = await codeAt(secret, 30);

    const wrongPassword = await call(tokens, 'disable', {
      password: 'definitely-the-wrong-password',
      code,
    });
    expect(wrongPassword.status).toBe(400);
    expect(wrongPassword.body.error.code).toBe('VERIFICATION_FAILED');

    const wrongCodeResult = await call(tokens, 'disable', {
      password: PASSWORD,
      code: await wrongCode(secret),
    });
    expect(wrongCodeResult.status).toBe(400);
    expect(wrongCodeResult.body.error.code).toBe('VERIFICATION_FAILED');
    expect((await User.findById(customer._id)).mfaEnabled).toBe(true);

    const ok = await call(tokens, 'disable', { password: PASSWORD, code });
    expect(ok.status).toBe(200);
  });

  it('replaces all recovery codes, and the old ones stop working', async () => {
    const customer = await makeUser();
    const { secret, tokens, recoveryCodes } = await enrol(customer, 'storefront');

    const res = await call(tokens, 'regenerate-recovery-codes', {
      password: PASSWORD,
      code: await codeAt(secret, 30),
    });
    expect(res.status).toBe(200);

    const fresh = res.body.data.recoveryCodes;
    expect(fresh).toHaveLength(10);
    for (const code of fresh) expect(recoveryCodes).not.toContain(code);

    const stored = await withSecrets(customer._id);
    expect(stored.mfaRecoveryCodeHashes).toHaveLength(10);
    expect(stored.mfaRecoveryCodeHashes).toContain(
      hashRecoveryCode(customer._id, normaliseRecoveryCode(fresh[0]))
    );
    expect(stored.mfaRecoveryCodeHashes).not.toContain(
      hashRecoveryCode(customer._id, normaliseRecoveryCode(recoveryCodes[0]))
    );

    const notices = emailsTo(customer.email, RECOVERY_CODES_REGENERATED_SUBJECT);
    expect(notices).toHaveLength(1);
    for (const code of fresh) expect(notices[0].text).not.toContain(code);
  });

  it('refuses both of these from a pending session', async () => {
    const customer = await makeUser();
    const { secret } = await enrol(customer, 'storefront');
    const pending = await login(customer, 'storefront');
    expect(pending.res.body.data.mfa.stage).toBe('pending');

    const body = { password: PASSWORD, code: await codeAt(secret, 30) };
    expect((await call(pending, 'disable', body)).status).toBe(401);
    expect((await call(pending, 'regenerate-recovery-codes', body)).status).toBe(401);
  });
});

describe('secrets, neighbours and limits', () => {
  it('never puts stored secrets in any response', async () => {
    const staff = await makeUser({ role: 'staff' });
    const { tokens, enabled, setup } = await enrol(staff, 'staff');
    const stored = await withSecrets(staff._id);

    const seen = await getSession(tokens);
    for (const body of [setup.body, enabled.body, seen.body]) {
      const text = JSON.stringify(body);
      expect(text).not.toContain(stored.mfaSecretEnc);
      expect(text).not.toContain('mfaSecretEnc');
      expect(text).not.toContain('mfaRecoveryCodeHashes');
      expect(text).not.toContain('passwordHash');
    }
  });

  it('is left switched on by a password reset', async () => {
    const customer = await makeUser();
    await enrol(customer, 'storefront');

    await request(app).post('/api/v1/auth/forgot-password').send({ email: customer.email });
    const mail = emailsTo(customer.email, PASSWORD_RESET_SUBJECT).at(-1);
    const code = /\b(\d{8})\b/.exec(mail.text)[1];

    const newPassword = 'a-brand-new-password-42';
    const reset = await request(app).post('/api/v1/auth/reset-password').send({
      email: customer.email,
      code,
      password: newPassword,
      passwordConfirmation: newPassword,
    });
    expect(reset.status).toBe(200);

    const stored = await withSecrets(customer._id);
    expect(stored.mfaEnabled).toBe(true);
    expect(stored.mfaSecretEnc).toBeTruthy();
    expect(stored.mfaRecoveryCodeHashes).toHaveLength(10);

    const next = await request(app)
      .post('/api/v1/auth/login')
      .set(asPortal('storefront'))
      .send({ email: customer.email, password: newPassword });
    expect(next.status).toBe(200);
    expect(next.body.data.mfa.stage).toBe('pending');
  });

  it('limits MFA requests per address', async () => {
    const limited = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, mfa: { windowSeconds: 900, max: 2 } },
    });
    const send = () =>
      request(limited)
        .post('/api/v1/auth/mfa/verify')
        .set(asPortal('staff'))
        .send({ code: '123456' });

    expect((await send()).status).toBe(401);
    expect((await send()).status).toBe(401);

    const blocked = await send();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});