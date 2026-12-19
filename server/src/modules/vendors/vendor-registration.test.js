import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../app.js';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { DEFAULT_RATE_LIMITS } from '../../config/rate-limits.js';
import { getEmailProvider } from '../../providers/email/index.js';
import { REGISTRATION_NOTICE_SUBJECT } from '../notifications/notifications.service.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { VerificationCode } from '../auth/verification-code.model.js';
import { LoginThrottle } from '../auth/login-throttle.model.js';
import { hashPassword } from '../auth/password.service.js';
import { sendEmailVerificationCode } from '../auth/verification.service.js';

const app = createApp();
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'a-long-test-password';
const CODE_SUBJECT = 'Your OnVendorsite verification code';

const asPortal = (portal) => ({ Origin: ORIGIN, 'X-Portal': portal });

function body(overrides = {}) {
  return {
    firstName: 'Vee',
    lastName: 'Ndu',
    email: 'vee@example.com',
    phone: '08031234567',
    password: PASSWORD,
    passwordConfirmation: PASSWORD,
    acceptTerms: true,
    acceptPrivacy: true,
    ...overrides,
  };
}

const registerVendor = (overrides) =>
  request(app).post('/api/v1/vendor/register').send(body(overrides));
const verify = (email, code) => request(app).post('/api/v1/auth/verify-email').send({ email, code });
const login = (email, password, portal) =>
  request(app).post('/api/v1/auth/login').set(asPortal(portal)).send({ email, password });

const emailsTo = (address, subject) =>
  getEmailProvider().sent.filter((m) => m.to === address && m.subject === subject);

function lastCode(address) {
  const last = emailsTo(address, CODE_SUBJECT).at(-1);
  return last ? /\b(\d{6})\b/.exec(last.text)?.[1] : undefined;
}

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await User.syncIndexes();
  await Session.syncIndexes();
  await VerificationCode.syncIndexes();
  await LoginThrottle.syncIndexes();
  await RateLimitCounter.syncIndexes();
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

describe('POST /api/v1/vendor/register', () => {
  it('creates a pending vendor with the role fixed by the server', async () => {
    const res = await registerVendor();
    expect(res.status).toBe(202);
    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toMatch(/^Registration received/);

    const user = await User.findOne({ email: 'vee@example.com' }).select('+passwordHash');
    expect(user.role).toBe('vendor');
    expect(user.status).toBe('pending_verification');
    expect(user.phone).toBe('+2348031234567');
    expect(user.policyVersion).toBe('draft-0');
    expect(user.termsAcceptedAt).toBeInstanceOf(Date);
    expect(user.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
  });

  it('emails one verification code, as it does for customers', async () => {
    await registerVendor();
    expect(emailsTo('vee@example.com', CODE_SUBJECT)).toHaveLength(1);
    expect(lastCode('vee@example.com')).toMatch(/^\d{6}$/);
  });

  it('activates the vendor when the code is entered, and the role stays vendor', async () => {
    await registerVendor();
    const res = await verify('vee@example.com', lastCode('vee@example.com'));
    expect(res.status).toBe(200);

    const user = await User.findOne({ email: 'vee@example.com' });
    expect(user.status).toBe('active');
    expect(user.role).toBe('vendor');
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
  });

  it('gives the identical answer for an email that already has an account, and warns the owner', async () => {
    await User.create({
      email: 'vee@example.com',
      firstName: 'Old',
      lastName: 'Owner',
      phone: '+2348099999999',
      passwordHash: await hashPassword(PASSWORD),
      role: 'customer',
      status: 'active',
    });

    const fresh = await registerVendor({ email: 'fresh@example.com', phone: '08011112222' });
    const duplicate = await registerVendor({ phone: '08033334444' });

    expect(duplicate.status).toBe(fresh.status);
    expect(duplicate.body).toEqual(fresh.body);
    expect(await User.countDocuments({ email: 'vee@example.com' })).toBe(1);
    expect((await User.findOne({ email: 'vee@example.com' })).role).toBe('customer');
    expect(emailsTo('vee@example.com', REGISTRATION_NOTICE_SUBJECT)).toHaveLength(1);
    expect(emailsTo('vee@example.com', CODE_SUBJECT)).toHaveLength(0);
  });

  it('refuses unexpected fields such as role and status', async () => {
    for (const extra of [{ role: 'admin' }, { status: 'active' }, { permissions: ['payroll.run'] }]) {
      const res = await registerVendor(extra);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects empty, malformed and injected input', async () => {
    const empty = await request(app).post('/api/v1/vendor/register').send({});
    expect(empty.status).toBe(400);
    expect(Object.keys(empty.body.error.fields)).toEqual(
      expect.arrayContaining(['firstName', 'lastName', 'email', 'phone', 'password'])
    );

    for (const overrides of [{ email: 'not-an-email' }, { email: { $gt: '' } }, { phone: '12345' }]) {
      expect((await registerVendor(overrides)).status).toBe(400);
    }
    expect(await User.countDocuments()).toBe(0);
  });

  it('tells an unverified vendor to verify, but only after the right password', async () => {
    await registerVendor();

    const right = await login('vee@example.com', PASSWORD, 'vendor');
    expect(right.status).toBe(403);
    expect(right.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    const wrong = await login('vee@example.com', 'definitely-the-wrong-password', 'vendor');
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('lets a verified vendor log in at the vendor portal and nowhere else', async () => {
    await registerVendor();
    await verify('vee@example.com', lastCode('vee@example.com'));

    const storefront = await login('vee@example.com', PASSWORD, 'storefront');
    expect(storefront.status).toBe(401);

    const vendor = await login('vee@example.com', PASSWORD, 'vendor');
    expect(vendor.status).toBe(200);
    expect(vendor.body.data.user.role).toBe('vendor');
    expect(vendor.body.data.portal).toBe('vendor');
    expect(vendor.body.data.mfa.stage).toBe('complete');
  });

  it('never activates admin, staff or agent accounts with a verification code', async () => {
    for (const role of ['admin', 'staff', 'agent']) {
      const email = `${role}-pending@example.com`;
      const user = await User.create({
        email,
        firstName: 'Pending',
        lastName: role,
        passwordHash: 'not-a-real-hash',
        role,
        status: 'pending_verification',
      });
      await sendEmailVerificationCode(user);

      const res = await verify(email, lastCode(email));
      expect(res.status, role).toBe(400);
      expect((await User.findOne({ email })).status, role).toBe('pending_verification');
    }
  });

  it('limits vendor registrations per address', async () => {
    const limited = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, register: { windowSeconds: 3600, max: 2 } },
    });
    const send = () => request(limited).post('/api/v1/vendor/register').send({});

    expect((await send()).status).toBe(400);
    expect((await send()).status).toBe(400);
    const blocked = await send();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});