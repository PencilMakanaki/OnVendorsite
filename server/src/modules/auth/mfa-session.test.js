import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../app.js';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { User } from '../users/user.model.js';
import { Session } from './session.model.js';
import { hashPassword } from './password.service.js';
import {
  completeSessionMfa,
  consumeMfaSessionAttempt,
  revokeOtherSessions,
} from './session.service.js';

const app = createApp();
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'a-long-test-password';
const DAY = 24 * 60 * 60;

let passwordHash;
let counter = 0;

const asPortal = (portal) => ({ Origin: ORIGIN, 'X-Portal': portal });

async function makeUser(overrides = {}) {
  counter += 1;
  return User.create({
    email: `mfasession${counter}@example.com`,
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

const getSession = (tokens) =>
  request(app)
    .get('/api/v1/auth/session')
    .set(asPortal(tokens.portal))
    .set('Cookie', cookieHeader(tokens));

const refresh = (tokens) =>
  request(app)
    .post('/api/v1/auth/refresh')
    .set(asPortal(tokens.portal))
    .set('Cookie', cookieHeader(tokens));

const logoutAll = (tokens) =>
  request(app)
    .post('/api/v1/auth/logout-all')
    .set(asPortal(tokens.portal))
    .set('Cookie', cookieHeader(tokens))
    .set('X-CSRF-Token', tokens.csrf);

function expectNear(actual, expected) {
  expect(Math.abs(actual - expected)).toBeLessThan(5000);
}

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await User.syncIndexes();
  await Session.syncIndexes();
  passwordHash = await hashPassword(PASSWORD);
});

beforeEach(async () => {
  await User.deleteMany({});
  await Session.deleteMany({});
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

describe('login for MFA accounts', () => {
  it('gives staff and admin a pending session limited to ten minutes', async () => {
    for (const [role, portal] of [
      ['staff', 'staff'],
      ['admin', 'admin'],
    ]) {
      const user = await makeUser({ role });
      const { res, access } = await login(user, portal);

      expect(res.status).toBe(200);
      expect(access).toBeTruthy();
      expect(res.body.data.mfa).toMatchObject({ stage: 'pending', enrolled: false, required: true });
      expect(res.body.data.mfa.deadline).toBeTruthy();

      const stored = await Session.findOne({ userId: user._id });
      expect(stored.mfaStage).toBe('pending');
      expect(stored.mfaAttempts).toBe(0);

      const created = stored.createdAt.getTime();
      expectNear(stored.mfaDeadline.getTime() - created, 10 * 60 * 1000);
      expect(stored.accessExpiresAt.getTime()).toBeLessThanOrEqual(stored.mfaDeadline.getTime());
      expect(stored.idleExpiresAt.getTime()).toBeLessThanOrEqual(stored.mfaDeadline.getTime());
    }
  });

  it('gives a customer who switched MFA on a pending session, and others a complete one', async () => {
    const withMfa = await makeUser({ mfaEnabled: true });
    const without = await makeUser();

    const a = await login(withMfa, 'storefront');
    expect(a.res.body.data.mfa).toMatchObject({ stage: 'pending', enrolled: true, required: false });

    const b = await login(without, 'storefront');
    expect(b.res.body.data.mfa).toMatchObject({ stage: 'complete', enrolled: false, required: false });
    expect(b.res.body.data.mfa.deadline).toBeUndefined();
  });

  it('does not record a last login until MFA is complete', async () => {
    const staff = await makeUser({ role: 'staff' });
    await login(staff, 'staff');
    expect((await User.findById(staff._id)).lastLoginAt).toBeUndefined();

    const customer = await makeUser();
    await login(customer, 'storefront');
    expect((await User.findById(customer._id)).lastLoginAt).toBeInstanceOf(Date);
  });
});

describe('pending sessions', () => {
  it('work on the session endpoint but are refused by normal routes', async () => {
    const staff = await makeUser({ role: 'staff' });
    const tokens = await login(staff, 'staff');

    const seen = await getSession(tokens);
    expect(seen.status).toBe(200);
    expect(seen.body.data.mfa.stage).toBe('pending');

    const blocked = await logoutAll(tokens);
    expect(blocked.status).toBe(401);
    expect(blocked.body.error.code).toBe('UNAUTHENTICATED');
    expect(await Session.countDocuments({ revokedAt: null })).toBe(1);
  });

  it('cannot be refreshed', async () => {
    const staff = await makeUser({ role: 'staff' });
    const tokens = await login(staff, 'staff');

    const res = await refresh(tokens);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('stop working after the ten-minute deadline', async () => {
    const staff = await makeUser({ role: 'staff' });
    const tokens = await login(staff, 'staff');
    expect((await getSession(tokens)).status).toBe(200);

    await Session.updateOne({}, { $set: { mfaDeadline: new Date(Date.now() - 1000) } });
    expect((await getSession(tokens)).status).toBe(401);
  });
});

describe('completing the MFA stage', () => {
  it('replaces both tokens, completes the session and sets the full lifetimes', async () => {
    const table = [
      ['staff', 'staff', 1 * DAY, 7 * DAY],
      ['admin', 'admin', 30 * 60, 12 * 60 * 60],
    ];

    for (const [role, portal, idleSeconds, absoluteSeconds] of table) {
      const user = await makeUser({ role });
      const old = await login(user, portal);
      const session = await Session.findOne({ userId: user._id });

      const done = await completeSessionMfa(session, user);
      expect(done).not.toBeNull();
      expect(done.accessToken).not.toBe(old.access);
      expect(done.refreshToken).not.toBe(old.refresh);

      expect((await getSession(old)).status).toBe(401);

      const fresh = { portal, access: done.accessToken, refresh: done.refreshToken, csrf: old.csrf };
      const seen = await getSession(fresh);
      expect(seen.status).toBe(200);
      expect(seen.body.data.mfa.stage).toBe('complete');

      const stored = await Session.findOne({ userId: user._id });
      expect(stored.mfaStage).toBe('complete');
      expect(stored.mfaDeadline).toBeUndefined();
      expectNear(stored.idleExpiresAt.getTime() - Date.now(), idleSeconds * 1000);
      expectNear(stored.accessExpiresAt.getTime() - Date.now(), 15 * 60 * 1000);
      expectNear(stored.absoluteExpiresAt.getTime() - stored.createdAt.getTime(), absoluteSeconds * 1000);
      expect((await User.findById(user._id)).lastLoginAt).toBeInstanceOf(Date);

      expect((await logoutAll(fresh)).status).toBe(200);
    }
  });

  it('can only be done once', async () => {
    const staff = await makeUser({ role: 'staff' });
    await login(staff, 'staff');
    const session = await Session.findOne({ userId: staff._id });

    expect(await completeSessionMfa(session, staff)).not.toBeNull();
    expect(await completeSessionMfa(session, staff)).toBeNull();
  });

  it('cannot complete an expired or revoked session', async () => {
    const first = await makeUser({ role: 'staff' });
    await login(first, 'staff');
    await Session.updateOne({ userId: first._id }, { $set: { mfaDeadline: new Date(Date.now() - 1000) } });
    expect(await completeSessionMfa(await Session.findOne({ userId: first._id }), first)).toBeNull();

    const second = await makeUser({ role: 'staff' });
    await login(second, 'staff');
    await Session.updateOne({ userId: second._id }, { $set: { revokedAt: new Date() } });
    expect(await completeSessionMfa(await Session.findOne({ userId: second._id }), second)).toBeNull();
  });
});

describe('attempt counting on sessions', () => {
  it('counts attempts on a pending session and stops at five', async () => {
    const staff = await makeUser({ role: 'staff' });
    await login(staff, 'staff');
    const session = await Session.findOne({ userId: staff._id });

    for (let n = 1; n <= 5; n += 1) {
      const doc = await consumeMfaSessionAttempt(session._id);
      expect(doc).not.toBeNull();
      expect(doc.mfaAttempts).toBe(n);
    }

    expect(await consumeMfaSessionAttempt(session._id)).toBeNull();
    expect((await Session.findById(session._id)).mfaAttempts).toBe(5);
  });

  it('does not count attempts on complete sessions or after the deadline', async () => {
    const customer = await makeUser();
    await login(customer, 'storefront');
    const complete = await Session.findOne({ userId: customer._id });
    expect(await consumeMfaSessionAttempt(complete._id)).toBeNull();
    expect((await Session.findById(complete._id)).mfaAttempts).toBe(0);

    const staff = await makeUser({ role: 'staff' });
    await login(staff, 'staff');
    await Session.updateOne({ userId: staff._id }, { $set: { mfaDeadline: new Date(Date.now() - 1000) } });
    const late = await Session.findOne({ userId: staff._id });
    expect(await consumeMfaSessionAttempt(late._id)).toBeNull();
    expect((await Session.findById(late._id)).mfaAttempts).toBe(0);
  });
});

describe('revoking other sessions', () => {
  it('keeps the named session and revokes the rest, only for that user', async () => {
    const user = await makeUser();
    const other = await makeUser();
    await login(user, 'storefront');
    await login(user, 'storefront');
    await login(user, 'storefront');
    await login(other, 'storefront');

    const keep = (await Session.find({ userId: user._id }).sort({ createdAt: 1 }))[0];
    const changed = await revokeOtherSessions(user._id, keep._id, 'mfa_enabled');

    expect(changed).toBe(2);
    expect(await Session.countDocuments({ userId: user._id, revokedAt: null })).toBe(1);
    expect((await Session.findById(keep._id)).revokedAt).toBeUndefined();
    expect(await Session.countDocuments({ userId: other._id, revokedAt: null })).toBe(1);

    const revoked = await Session.find({ userId: user._id, revokedAt: { $ne: null } });
    expect(revoked).toHaveLength(2);
    for (const session of revoked) expect(session.revokedReason).toBe('mfa_enabled');
  });
});