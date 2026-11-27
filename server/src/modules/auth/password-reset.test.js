import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../app.js';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { DEFAULT_RATE_LIMITS } from '../../config/rate-limits.js';
import { getEmailProvider } from '../../providers/email/index.js';
import {
  PASSWORD_RESET_SUBJECT,
  PASSWORD_CHANGED_SUBJECT,
} from '../notifications/notifications.service.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from './session.model.js';
import { VerificationCode } from './verification-code.model.js';
import { LoginThrottle } from './login-throttle.model.js';
import { hashPassword } from './password.service.js';
import { sendEmailVerificationCode } from './verification.service.js';

const app = createApp();
const ORIGIN = 'http://localhost:5173';
const OLD_PASSWORD = 'a-long-test-password';
const NEW_PASSWORD = 'a-brand-new-password-42';

let passwordHash;
let counter = 0;

async function makeUser(overrides = {}) {
  counter += 1;
  return User.create({
    email: `reset${counter}@example.com`,
    firstName: 'Test',
    lastName: 'Person',
    passwordHash,
    role: 'customer',
    status: 'active',
    ...overrides,
  });
}

const forgot = (email) => request(app).post('/api/v1/auth/forgot-password').send({ email });
const reset = (payload) => request(app).post('/api/v1/auth/reset-password').send(payload);

const resetBody = (email, code, overrides = {}) => ({
  email,
  code,
  password: NEW_PASSWORD,
  passwordConfirmation: NEW_PASSWORD,
  ...overrides,
});

const loginAs = (email, password) =>
  request(app)
    .post('/api/v1/auth/login')
    .set({ Origin: ORIGIN, 'X-Portal': 'storefront' })
    .send({ email, password });

function sessionCookie(res) {
  const line = (res.headers['set-cookie'] ?? []).find((entry) =>
    entry.startsWith('ovs_storefront_access=')
  );
  return line?.split(';')[0];
}

async function sessionStatus(cookie) {
  const res = await request(app)
    .get('/api/v1/auth/session')
    .set({ Origin: ORIGIN, 'X-Portal': 'storefront' })
    .set('Cookie', cookie);
  return res.status;
}

const emailsTo = (address, subject) =>
  getEmailProvider().sent.filter((m) => m.to === address && m.subject === subject);

function lastResetCode(address) {
  const last = emailsTo(address, PASSWORD_RESET_SUBJECT).at(-1);
  return last ? /\b(\d{8})\b/.exec(last.text)?.[1] : undefined;
}

const wrongCodeFor = (code) => (code === '00000000' ? '11111111' : '00000000');

const storedHash = async (userId) =>
  (await User.findById(userId).select('+passwordHash')).passwordHash;

// Makes existing codes look older, so the 60-second cooldown has passed.
async function backdateCodes(seconds) {
  await VerificationCode.collection.updateMany(
    {},
    { $set: { createdAt: new Date(Date.now() - seconds * 1000) } }
  );
}

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await User.syncIndexes();
  await Session.syncIndexes();
  await VerificationCode.syncIndexes();
  await LoginThrottle.syncIndexes();
  await RateLimitCounter.syncIndexes();
  passwordHash = await hashPassword(OLD_PASSWORD);
});

beforeEach(async () => {
  await User.deleteMany({});
  await Session.deleteMany({});
  await VerificationCode.deleteMany({});
  await LoginThrottle.deleteMany({});
  await RateLimitCounter.deleteMany({});
  getEmailProvider().clear();
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

describe('requesting a reset code', () => {
  it('emails an 8-digit code and stores only a keyed hash', async () => {
    const user = await makeUser();

    const res = await forgot(user.email);
    expect(res.status).toBe(202);

    expect(emailsTo(user.email, PASSWORD_RESET_SUBJECT)).toHaveLength(1);
    const code = lastResetCode(user.email);
    expect(code).toMatch(/^\d{8}$/);

    const stored = await VerificationCode.findOne();
    expect(stored.purpose).toBe('password_reset');
    expect(stored.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.codeHash).not.toContain(code);
    expect(stored.attempts).toBe(0);
  });

  it('respects the resend cooldown, and a new code replaces the old one', async () => {
    const user = await makeUser();
    await forgot(user.email);
    const first = lastResetCode(user.email);

    await forgot(user.email);
    expect(emailsTo(user.email, PASSWORD_RESET_SUBJECT)).toHaveLength(1);

    await backdateCodes(120);
    await forgot(user.email);
    expect(emailsTo(user.email, PASSWORD_RESET_SUBJECT)).toHaveLength(2);
    const second = lastResetCode(user.email);

    if (first !== second) {
      const oldCode = await reset(resetBody(user.email, first));
      expect(oldCode.status).toBe(400);
    }

    const newCode = await reset(resetBody(user.email, second));
    expect(newCode.status).toBe(200);
  });

  it('allows at most 5 codes per hour', async () => {
    const user = await makeUser();
    await forgot(user.email);
    for (let n = 1; n <= 4; n += 1) {
      await backdateCodes(120);
      await forgot(user.email);
    }
    expect(emailsTo(user.email, PASSWORD_RESET_SUBJECT)).toHaveLength(5);

    await backdateCodes(120);
    const res = await forgot(user.email);
    expect(res.status).toBe(202);
    expect(emailsTo(user.email, PASSWORD_RESET_SUBJECT)).toHaveLength(5);
  });

  it('gives identical responses for known and unknown emails, and emails only the known one', async () => {
    const user = await makeUser();
    const stranger = 'nobody@example.com';

    const knownForgot = await forgot(user.email);
    const unknownForgot = await forgot(stranger);
    expect(unknownForgot.status).toBe(knownForgot.status);
    expect(unknownForgot.body).toEqual(knownForgot.body);
    expect(emailsTo(stranger, PASSWORD_RESET_SUBJECT)).toHaveLength(0);

    const code = lastResetCode(user.email);
    const knownReset = await reset(resetBody(user.email, wrongCodeFor(code)));
    const unknownReset = await reset(resetBody(stranger, '12345678'));
    expect(unknownReset.status).toBe(knownReset.status);
    expect(unknownReset.body).toEqual(knownReset.body);
  });

  it('sends nothing for pending, suspended or deactivated accounts', async () => {
    for (const status of ['pending_verification', 'suspended', 'deactivated']) {
      const user = await makeUser({ status });
      const res = await forgot(user.email);
      expect(res.status).toBe(202);
      expect(emailsTo(user.email, PASSWORD_RESET_SUBJECT)).toHaveLength(0);
    }
    expect(await VerificationCode.countDocuments()).toBe(0);
  });
});

describe('resetting the password', () => {
  it('changes the password once, and the code cannot be reused', async () => {
    const user = await makeUser();
    await forgot(user.email);
    const code = lastResetCode(user.email);

    const res = await reset(resetBody(user.email, code));
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    expect((await loginAs(user.email, NEW_PASSWORD)).status).toBe(200);
    expect((await loginAs(user.email, OLD_PASSWORD)).status).toBe(401);

    const changed = await User.findById(user._id);
    expect(changed.passwordChangedAt).toBeInstanceOf(Date);

    const again = await reset(resetBody(user.email, code, { password: 'yet-another-password-77', passwordConfirmation: 'yet-another-password-77' }));
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('INVALID_OR_EXPIRED_CODE');

    const notices = emailsTo(user.email, PASSWORD_CHANGED_SUBJECT);
    expect(notices).toHaveLength(1);
    expect(notices[0].text).not.toContain(NEW_PASSWORD);
    expect(notices[0].text).not.toContain(OLD_PASSWORD);
  });

  it('revokes every session of the account', async () => {
    const user = await makeUser();
    const first = sessionCookie(await loginAs(user.email, OLD_PASSWORD));
    const second = sessionCookie(await loginAs(user.email, OLD_PASSWORD));
    expect(await sessionStatus(first)).toBe(200);
    expect(await sessionStatus(second)).toBe(200);

    await forgot(user.email);
    const res = await reset(resetBody(user.email, lastResetCode(user.email)));
    expect(res.status).toBe(200);

    expect(await sessionStatus(first)).toBe(401);
    expect(await sessionStatus(second)).toBe(401);

    const sessions = await Session.find({ userId: user._id });
    expect(sessions).toHaveLength(2);
    for (const session of sessions) expect(session.revokedReason).toBe('password_reset');
  });

  it('works during a login lock, and clears the lock', async () => {
    const user = await makeUser();
    for (let n = 1; n <= 3; n += 1) {
      expect((await loginAs(user.email, 'definitely-the-wrong-password')).status).toBe(401);
    }
    expect((await loginAs(user.email, OLD_PASSWORD)).status).toBe(429);

    const requested = await forgot(user.email);
    expect(requested.status).toBe(202);
    const res = await reset(resetBody(user.email, lastResetCode(user.email)));
    expect(res.status).toBe(200);
    expect(await LoginThrottle.countDocuments()).toBe(0);

    expect((await loginAs(user.email, NEW_PASSWORD)).status).toBe(200);
  });

  it('rejects a wrong code, counts the attempt and leaves the password alone', async () => {
    const user = await makeUser();
    await forgot(user.email);
    const code = lastResetCode(user.email);
    const before = await storedHash(user._id);

    const res = await reset(resetBody(user.email, wrongCodeFor(code)));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_OR_EXPIRED_CODE');

    expect((await VerificationCode.findOne()).attempts).toBe(1);
    expect(await storedHash(user._id)).toBe(before);
  });

  it('rejects an expired code', async () => {
    const user = await makeUser();
    await forgot(user.email);
    const code = lastResetCode(user.email);
    const before = await storedHash(user._id);
    await VerificationCode.updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    const res = await reset(resetBody(user.email, code));
    expect(res.status).toBe(400);
    expect(await storedHash(user._id)).toBe(before);
  });

  it('locks the code after 5 wrong attempts, even for the right code', async () => {
    const user = await makeUser();
    await forgot(user.email);
    const code = lastResetCode(user.email);
    const before = await storedHash(user._id);

    for (let n = 1; n <= 5; n += 1) {
      const res = await reset(resetBody(user.email, wrongCodeFor(code)));
      expect(res.status).toBe(400);
    }

    const right = await reset(resetBody(user.email, code));
    expect(right.status).toBe(400);
    expect(await storedHash(user._id)).toBe(before);
  });

  it('cannot be beaten by many guesses at the same moment', async () => {
    const user = await makeUser();
    await forgot(user.email);
    const code = lastResetCode(user.email);
    const wrong = wrongCodeFor(code);

    await Promise.all(
      Array.from({ length: 10 }, () => reset(resetBody(user.email, wrong)))
    );

    expect((await VerificationCode.findOne()).attempts).toBe(5);
    const right = await reset(resetBody(user.email, code));
    expect(right.status).toBe(400);
  });

  it('does not reset an account that was suspended after the code was sent', async () => {
    const user = await makeUser();
    await forgot(user.email);
    const code = lastResetCode(user.email);
    const before = await storedHash(user._id);
    await User.updateOne({ _id: user._id }, { $set: { status: 'suspended' } });

    const res = await reset(resetBody(user.email, code));
    expect(res.status).toBe(400);
    expect(await storedHash(user._id)).toBe(before);
    expect((await User.findById(user._id)).status).toBe('suspended');
  });

  it('ignores email verification codes', async () => {
    const user = await makeUser();
    await sendEmailVerificationCode(user);
    expect(await VerificationCode.countDocuments({ purpose: 'email_verification' })).toBe(1);
    const before = await storedHash(user._id);

    const res = await reset(resetBody(user.email, '12345678'));
    expect(res.status).toBe(400);

    const verification = await VerificationCode.findOne({ purpose: 'email_verification' });
    expect(verification.attempts).toBe(0);
    expect(verification.usedAt).toBeUndefined();
    expect(await VerificationCode.countDocuments({ purpose: 'password_reset' })).toBe(0);
    expect(await storedHash(user._id)).toBe(before);
  });
});

describe('request checks', () => {
  it('rejects badly shaped requests', async () => {
    const user = await makeUser();

    const badForgot = [
      {},
      { email: 123 },
      { email: 'not-an-email' },
      { email: { $gt: '' } },
      { email: user.email, extra: true },
    ];
    for (const body of badForgot) {
      const res = await request(app).post('/api/v1/auth/forgot-password').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }

    const badReset = [
      {},
      resetBody(user.email, '1234567'),
      resetBody(user.email, 'abcdefgh'),
      resetBody(user.email, { $ne: null }),
      resetBody({ $gt: '' }, '12345678'),
      resetBody(user.email, '12345678', { extra: true }),
    ];
    for (const body of badReset) {
      const res = await reset(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('enforces the password rules without using up the code', async () => {
    const user = await makeUser();
    await forgot(user.email);
    const code = lastResetCode(user.email);

    const tooShort = await reset(resetBody(user.email, code, { password: 'short', passwordConfirmation: 'short' }));
    expect(tooShort.status).toBe(400);
    expect(tooShort.body.error.fields.password).toBeDefined();

    const mismatch = await reset(resetBody(user.email, code, { passwordConfirmation: 'something-different-1' }));
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.error.fields.passwordConfirmation).toBeDefined();

    expect((await VerificationCode.findOne()).attempts).toBe(0);

    const ok = await reset(resetBody(user.email, code));
    expect(ok.status).toBe(200);
  });

  it('never echoes the new password in any response or email', async () => {
    const secret = 'zebra-quantum-7391-unique-new';
    const user = await makeUser();
    await forgot(user.email);
    const code = lastResetCode(user.email);

    const failed = await reset(resetBody(user.email, code, { password: secret, passwordConfirmation: `${secret}-different` }));
    expect(failed.status).toBe(400);
    expect(JSON.stringify(failed.body)).not.toContain(secret);

    const succeeded = await reset(resetBody(user.email, code, { password: secret, passwordConfirmation: secret }));
    expect(succeeded.status).toBe(200);
    expect(JSON.stringify(succeeded.body)).not.toContain(secret);
    expect(JSON.stringify(getEmailProvider().sent)).not.toContain(secret);
  });
});

describe('rate limits on the reset routes', () => {
  const limits = {
    ...DEFAULT_RATE_LIMITS,
    forgotPassword: { windowSeconds: 3600, max: 2 },
    resetPassword: { windowSeconds: 900, max: 2 },
  };

  it('limits forgot-password', async () => {
    const limited = createApp({ rateLimits: limits });

    for (let n = 1; n <= 2; n += 1) {
      const res = await request(limited).post('/api/v1/auth/forgot-password').send({});
      expect(res.status).toBe(400);
    }

    const blocked = await request(limited).post('/api/v1/auth/forgot-password').send({});
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });

  it('limits reset-password', async () => {
    const limited = createApp({ rateLimits: limits });

    for (let n = 1; n <= 2; n += 1) {
      const res = await request(limited).post('/api/v1/auth/reset-password').send({});
      expect(res.status).toBe(400);
    }

    const blocked = await request(limited).post('/api/v1/auth/reset-password').send({});
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});