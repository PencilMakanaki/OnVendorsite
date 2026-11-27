import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../app.js';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { getEmailProvider } from '../../providers/email/index.js';
import { FAILED_LOGIN_ALERT_SUBJECT } from '../notifications/notifications.service.js';
import { User } from '../users/user.model.js';
import { Session } from './session.model.js';
import { LoginThrottle } from './login-throttle.model.js';
import { hashPassword } from './password.service.js';
import { delaySecondsFor, throttleKey } from './login-throttle.service.js';

const app = createApp();
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'a-long-test-password';
const WRONG = 'definitely-the-wrong-password';

let passwordHash;
let counter = 0;

const asPortal = (portal) => ({ Origin: ORIGIN, 'X-Portal': portal });

async function makeUser(overrides = {}) {
  counter += 1;
  return User.create({
    email: `throttle${counter}@example.com`,
    firstName: 'Test',
    lastName: 'Person',
    passwordHash,
    role: 'customer',
    status: 'active',
    ...overrides,
  });
}

const attempt = (email, password = PASSWORD, portal = 'storefront') =>
  request(app).post('/api/v1/auth/login').set(asPortal(portal)).send({ email, password });

const throttleDoc = (email) => LoginThrottle.findOne({ key: throttleKey(email) }).lean();
const expireLock = (email) =>
  LoginThrottle.updateOne({ key: throttleKey(email) }, { $set: { lockedUntil: new Date(Date.now() - 1000) } });
const retryAfter = (res) => Number(res.headers['retry-after']);
const alertsTo = (email) =>
  getEmailProvider().sent.filter((m) => m.to === email && m.subject === FAILED_LOGIN_ALERT_SUBJECT);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await User.syncIndexes();
  await Session.syncIndexes();
  await LoginThrottle.syncIndexes();
  passwordHash = await hashPassword(PASSWORD);
});

beforeEach(async () => {
  await User.deleteMany({});
  await Session.deleteMany({});
  await LoginThrottle.deleteMany({});
  getEmailProvider().clear();
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

describe('delay schedule', () => {
  it('follows the approved schedule and the cap', () => {
    const expected = [0, 0, 15, 30, 45, 60, 75, 90, 105, 120];
    expected.forEach((seconds, index) => {
      expect(delaySecondsFor(index + 1, 900)).toBe(seconds);
    });
    expect(delaySecondsFor(60, 900)).toBe(870);
    expect(delaySecondsFor(62, 900)).toBe(900);
    expect(delaySecondsFor(100, 900)).toBe(900);
    expect(delaySecondsFor(6, 40)).toBe(40);
  });
});

describe('login lock', () => {
  it('has no wait for two failures, then locks, and refuses even the right password', async () => {
    const user = await makeUser();

    for (let n = 1; n <= 2; n += 1) {
      const res = await attempt(user.email, WRONG);
      expect(res.status).toBe(401);
      expect(res.headers['retry-after']).toBeUndefined();
      expect(res.body.error.retryAfterSeconds).toBeUndefined();
    }

    const third = await attempt(user.email, WRONG);
    expect(third.status).toBe(401);
    expect(retryAfter(third)).toBeGreaterThanOrEqual(14);
    expect(retryAfter(third)).toBeLessThanOrEqual(15);
    expect(third.body.error.retryAfterSeconds).toBe(retryAfter(third));

    const blocked = await attempt(user.email, WRONG);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_ATTEMPTS');
    expect(typeof blocked.body.error.retryAfterSeconds).toBe('number');
    expect(retryAfter(blocked)).toBeGreaterThanOrEqual(1);
    expect(retryAfter(blocked)).toBeLessThanOrEqual(15);

    const rightButLocked = await attempt(user.email, PASSWORD);
    expect(rightButLocked.status).toBe(429);
    expect(await Session.countDocuments()).toBe(0);
  });

  it('does not extend the lock or change the count when locked attempts are refused', async () => {
    const user = await makeUser();
    for (let n = 1; n <= 3; n += 1) await attempt(user.email, WRONG);

    const before = await throttleDoc(user.email);
    for (let n = 1; n <= 3; n += 1) {
      expect((await attempt(user.email, WRONG)).status).toBe(429);
    }
    const after = await throttleDoc(user.email);

    expect(after.failures).toBe(3);
    expect(after.lockedUntil.getTime()).toBe(before.lockedUntil.getTime());
  });

  it('grows the wait in 15-second steps up to the tenth failure', async () => {
    const user = await makeUser();
    const expected = [0, 0, 15, 30, 45, 60, 75, 90, 105, 120];

    for (let n = 1; n <= 10; n += 1) {
      const res = await attempt(user.email, WRONG);
      expect(res.status).toBe(401);

      const wait = expected[n - 1];
      if (wait === 0) {
        expect(res.headers['retry-after']).toBeUndefined();
      } else {
        expect(retryAfter(res)).toBeGreaterThanOrEqual(wait - 1);
        expect(retryAfter(res)).toBeLessThanOrEqual(wait);
      }
      await expireLock(user.email);
    }
  });

  it('caps the wait at the configured maximum', async () => {
    const user = await makeUser();
    await LoginThrottle.create({
      key: throttleKey(user.email),
      failures: 100,
      lastFailureAt: new Date(),
      lockedUntil: new Date(Date.now() - 1000),
      expireAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    const res = await attempt(user.email, WRONG);
    expect(res.status).toBe(401);
    expect(retryAfter(res)).toBeGreaterThanOrEqual(899);
    expect(retryAfter(res)).toBeLessThanOrEqual(900);
  });
});

describe('resetting the counter', () => {
  it('forgets earlier failures after a successful login', async () => {
    const user = await makeUser();
    await attempt(user.email, WRONG);
    await attempt(user.email, WRONG);

    expect((await attempt(user.email, PASSWORD)).status).toBe(200);
    expect(await throttleDoc(user.email)).toBeNull();

    for (let n = 1; n <= 2; n += 1) {
      const res = await attempt(user.email, WRONG);
      expect(res.status).toBe(401);
      expect(res.headers['retry-after']).toBeUndefined();
    }
  });

  it('lets the right password in once a lock has expired, and resets', async () => {
    const user = await makeUser();
    for (let n = 1; n <= 3; n += 1) await attempt(user.email, WRONG);
    await expireLock(user.email);

    expect((await attempt(user.email, PASSWORD)).status).toBe(200);
    expect(await throttleDoc(user.email)).toBeNull();
  });

  it('forgets failures after 24 hours without a failed attempt', async () => {
    const user = await makeUser();
    await attempt(user.email, WRONG);
    await attempt(user.email, WRONG);

    await LoginThrottle.updateOne(
      { key: throttleKey(user.email) },
      { $set: { lastFailureAt: new Date(Date.now() - 25 * 60 * 60 * 1000) } }
    );

    const res = await attempt(user.email, WRONG);
    expect(res.status).toBe(401);
    expect(res.headers['retry-after']).toBeUndefined();
    expect((await throttleDoc(user.email)).failures).toBe(1);
  });

  it('clears the counter when a correct password meets an unverified customer', async () => {
    const pending = await makeUser({ status: 'pending_verification' });
    await attempt(pending.email, WRONG);
    await attempt(pending.email, WRONG);

    const res = await attempt(pending.email, PASSWORD);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    expect(await throttleDoc(pending.email)).toBeNull();
  });
});

describe('guessing in parallel and across accounts', () => {
  it('lets only three of ten simultaneous guesses be evaluated', async () => {
    const user = await makeUser();

    const results = await Promise.all(
      Array.from({ length: 10 }, () => attempt(user.email, WRONG))
    );

    const statuses = results.map((result) => result.status);
    expect(statuses.filter((status) => status === 401)).toHaveLength(3);
    expect(statuses.filter((status) => status === 429)).toHaveLength(7);
    expect((await throttleDoc(user.email)).failures).toBe(3);
  });

  it('behaves the same for an email that does not exist', async () => {
    const known = await makeUser();
    const knownRun = [];
    const unknownRun = [];

    for (let n = 1; n <= 4; n += 1) {
      knownRun.push(await attempt(known.email, WRONG));
      unknownRun.push(await attempt('nobody-here@example.com', WRONG));
    }

    expect(unknownRun.map((r) => r.status)).toEqual(knownRun.map((r) => r.status));
    expect(knownRun.map((r) => r.status)).toEqual([401, 401, 401, 429]);
    expect(unknownRun[3].body.error.code).toBe(knownRun[3].body.error.code);
    expect(unknownRun[3].body.error.message).toBe(knownRun[3].body.error.message);
    expect(typeof unknownRun[2].body.error.retryAfterSeconds).toBe('number');
  });

  it('counts a correct password on the wrong portal as a failure', async () => {
    const customer = await makeUser();

    for (let n = 1; n <= 3; n += 1) {
      const res = await attempt(customer.email, PASSWORD, 'vendor');
      expect(res.status).toBe(401);
    }

    const next = await attempt(customer.email, PASSWORD, 'storefront');
    expect(next.status).toBe(429);
    expect(await Session.countDocuments()).toBe(0);
  });

  it('does not count requests that fail validation', async () => {
    const bad = [{}, { email: { $gt: '' }, password: PASSWORD }, { email: 'a@example.com' }];
    for (const body of bad) {
      const res = await request(app).post('/api/v1/auth/login').set(asPortal('storefront')).send(body);
      expect(res.status).toBe(400);
    }
    expect(await LoginThrottle.countDocuments()).toBe(0);
  });

  it('stores a keyed hash, never the email', async () => {
    const user = await makeUser();
    await attempt(user.email, WRONG);

    const doc = await throttleDoc(user.email);
    expect(doc.key).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(doc)).not.toContain(user.email);
  });
});

describe('failed-login alert', () => {
  it('emails the owner once after five failures, and not again within the hour', async () => {
    const user = await makeUser();

    for (let n = 1; n <= 5; n += 1) {
      expect((await attempt(user.email, WRONG)).status).toBe(401);
      await expireLock(user.email);
    }

    await vi.waitFor(() => expect(alertsTo(user.email)).toHaveLength(1));
    expect(alertsTo(user.email)[0].text).not.toContain(WRONG);

    for (let n = 1; n <= 2; n += 1) {
      await attempt(user.email, WRONG);
      await expireLock(user.email);
    }
    await pause(400);
    expect(alertsTo(user.email)).toHaveLength(1);
  });

  it('sends nothing for an email that does not belong to an account', async () => {
    for (let n = 1; n <= 5; n += 1) {
      await attempt('stranger@example.com', WRONG);
      await expireLock('stranger@example.com');
    }
    await pause(400);
    expect(getEmailProvider().sent).toHaveLength(0);
  });
});