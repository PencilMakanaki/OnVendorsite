import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../app.js';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { User } from '../users/user.model.js';
import { Session } from './session.model.js';
import { hashPassword, hashPasswordWithParams, needsRehash } from './password.service.js';

const app = createApp();
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'a-long-test-password';
const WEAKER_PARAMS = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };
const DAY = 24 * 60 * 60;

let passwordHash;
let counter = 0;

const asPortal = (portal) => ({ Origin: ORIGIN, 'X-Portal': portal });

async function makeUser(overrides = {}) {
  counter += 1;
  return User.create({
    email: `user${counter}@example.com`,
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

function tokensFrom(res, portal) {
  return {
    portal,
    access: cookieValue(res, `ovs_${portal}_access`),
    refresh: cookieValue(res, `ovs_${portal}_refresh`),
    csrf: res.body?.data?.csrfToken,
  };
}

// "namedFor" lets a test send one portal's tokens under another portal's cookie names.
const cookieHeader = (tokens, namedFor = tokens.portal) =>
  `ovs_${namedFor}_access=${tokens.access}; ovs_${namedFor}_refresh=${tokens.refresh}`;

async function login(user, portal = 'storefront', password = PASSWORD) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .set(asPortal(portal))
    .send({ email: user.email, password });
  return { res, ...tokensFrom(res, portal) };
}

const getSession = (tokens, { portal = tokens.portal, namedFor = tokens.portal } = {}) =>
  request(app)
    .get('/api/v1/auth/session')
    .set(asPortal(portal))
    .set('Cookie', cookieHeader(tokens, namedFor));

const refresh = (tokens, { portal = tokens.portal, namedFor = tokens.portal } = {}) =>
  request(app)
    .post('/api/v1/auth/refresh')
    .set(asPortal(portal))
    .set('Cookie', cookieHeader(tokens, namedFor));

function logoutAll(tokens, csrf) {
  let req = request(app)
    .post('/api/v1/auth/logout-all')
    .set(asPortal(tokens.portal))
    .set('Cookie', cookieHeader(tokens));
  if (csrf !== undefined) req = req.set('X-CSRF-Token', csrf);
  return req;
}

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

describe('login', () => {
  it('logs a customer in with httpOnly cookies and stores only token hashes', async () => {
    const user = await makeUser();
    const { res, access, refresh: refreshToken, csrf } = await login(user);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toMatchObject({ email: user.email, role: 'customer' });
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(res.body.data.portal).toBe('storefront');
    expect(csrf).toBeTruthy();

    const bodyText = JSON.stringify(res.body);
    expect(bodyText).not.toContain(access);
    expect(bodyText).not.toContain(refreshToken);

    const lines = res.headers['set-cookie'];
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(line).toContain('HttpOnly');
      expect(line).toContain('SameSite=Lax');
      expect(line).not.toContain('Domain=');
    }
    expect(lines.find((line) => line.startsWith('ovs_storefront_access='))).toContain('Path=/api/v1;');
    expect(lines.find((line) => line.startsWith('ovs_storefront_refresh='))).toContain('Path=/api/v1/auth;');
    expect(res.headers['cache-control']).toContain('no-store');

    const stored = await Session.findOne({ userId: user._id });
    expect(stored.accessTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.refreshTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.accessTokenHash).not.toBe(access);
    expect(stored.refreshTokenHash).not.toBe(refreshToken);
    expect(stored.portal).toBe('storefront');
    expect((await User.findById(user._id)).lastLoginAt).toBeInstanceOf(Date);
  });

  it('gives the same generic answer for an unknown email, wrong password, wrong portal and suspended account', async () => {
    const good = await makeUser();
    const suspended = await makeUser({ status: 'suspended' });

    const attempts = [
      await login({ email: 'nobody@example.com' }),
      await login(good, 'storefront', 'wrong-password-here'),
      await login(good, 'vendor'),
      await login(suspended),
    ];

    for (const attempt of attempts) {
      expect(attempt.res.status).toBe(401);
      expect(attempt.res.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(attempt.res.body).toEqual(attempts[0].res.body);
      expect(attempt.access).toBeUndefined();
    }
    expect(await Session.countDocuments()).toBe(0);
  });

  it('tells an unverified customer to verify, but only after the right password', async () => {
    const pending = await makeUser({ status: 'pending_verification' });

    const right = await login(pending);
    expect(right.res.status).toBe(403);
    expect(right.res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    expect(right.access).toBeUndefined();

    const wrong = await login(pending, 'storefront', 'wrong-password-here');
    expect(wrong.res.status).toBe(401);
    expect(wrong.res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('lets a vendor in at the vendor portal only', async () => {
    const vendor = await makeUser({ role: 'vendor' });
    expect((await login(vendor, 'vendor')).res.status).toBe(200);
    expect((await login(vendor, 'storefront')).res.status).toBe(401);
  });

  it('rejects a missing or disallowed origin, and an ambiguous portal', async () => {
    const user = await makeUser();
    const url = '/api/v1/auth/login';
    const body = { email: user.email, password: PASSWORD };

    const none = await request(app).post(url).send(body);
    expect(none.status).toBe(403);
    expect(none.body.error.code).toBe('ORIGIN_REQUIRED');

    const bad = await request(app)
      .post(url)
      .set({ Origin: 'https://evil.example.com', 'X-Portal': 'storefront' })
      .send(body);
    expect(bad.status).toBe(403);
    expect(bad.body.error.code).toBe('ORIGIN_NOT_ALLOWED');

    const ambiguous = await request(app).post(url).set({ Origin: ORIGIN }).send(body);
    expect(ambiguous.status).toBe(403);
    expect(ambiguous.body.error.code).toBe('PORTAL_REQUIRED');

    expect(await Session.countDocuments()).toBe(0);
  });

  it('rejects badly shaped login requests', async () => {
    const user = await makeUser();
    const bad = [
      {},
      { email: { $gt: '' }, password: PASSWORD },
      { email: user.email, password: { $ne: null } },
      { email: user.email, password: PASSWORD, extra: true },
    ];
    for (const body of bad) {
      const res = await request(app).post('/api/v1/auth/login').set(asPortal('storefront')).send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('upgrades a password hash made with older settings at login', async () => {
    const weaker = await hashPasswordWithParams(PASSWORD, WEAKER_PARAMS);
    const user = await makeUser({ passwordHash: weaker });

    const { res } = await login(user);
    expect(res.status).toBe(200);

    const stored = await User.findById(user._id).select('+passwordHash');
    expect(stored.passwordHash).not.toBe(weaker);
    expect(needsRehash(stored.passwordHash)).toBe(false);
  });
});

describe('session endpoint', () => {
  beforeEach(async () => {
    await User.deleteMany({});
    await Session.deleteMany({});
  });

  it('returns the user and the same CSRF token that login gave', async () => {
    const user = await makeUser();
    const tokens = await login(user);

    const res = await getSession(tokens);
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(user.email);
    expect(res.body.data.csrfToken).toBe(tokens.csrf);
  });

  it('rejects missing, garbage and wrong-portal credentials', async () => {
    const user = await makeUser();
    const tokens = await login(user);

    const none = await request(app).get('/api/v1/auth/session').set(asPortal('storefront'));
    expect(none.status).toBe(401);
    expect(none.body.error.code).toBe('UNAUTHENTICATED');

    const garbage = await request(app)
      .get('/api/v1/auth/session')
      .set(asPortal('storefront'))
      .set('Cookie', 'ovs_storefront_access=garbage');
    expect(garbage.status).toBe(401);

    // Another portal does not see this portal's cookies.
    expect((await getSession(tokens, { portal: 'vendor' })).status).toBe(401);

    // Even if the tokens are sent under the vendor cookie names, the session belongs to the storefront.
    expect((await getSession(tokens, { portal: 'vendor', namedFor: 'vendor' })).status).toBe(401);

    const evil = await request(app)
      .get('/api/v1/auth/session')
      .set({ Origin: 'https://evil.example.com', 'X-Portal': 'storefront' })
      .set('Cookie', cookieHeader(tokens));
    expect(evil.status).toBe(403);
    expect(evil.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
  });

  it('rejects an expired access token and an expired session', async () => {
    const user = await makeUser();
    const tokens = await login(user);

    await Session.updateOne({}, { $set: { accessExpiresAt: new Date(Date.now() - 1000) } });
    expect((await getSession(tokens)).status).toBe(401);

    await Session.updateOne(
      {},
      {
        $set: {
          accessExpiresAt: new Date(Date.now() + 600000),
          absoluteExpiresAt: new Date(Date.now() - 1000),
        },
      }
    );
    expect((await getSession(tokens)).status).toBe(401);
  });

  it('stops working at once when the account is suspended or its role changes', async () => {
    const user = await makeUser();
    const tokens = await login(user);
    expect((await getSession(tokens)).status).toBe(200);

    await User.updateOne({ _id: user._id }, { $set: { status: 'suspended' } });
    expect((await getSession(tokens)).status).toBe(401);

    await User.updateOne({ _id: user._id }, { $set: { status: 'active' } });
    expect((await getSession(tokens)).status).toBe(200);

    await User.updateOne({ _id: user._id }, { $set: { role: 'vendor' } });
    expect((await getSession(tokens)).status).toBe(401);
  });

  it('stops working when the session is revoked', async () => {
    const user = await makeUser();
    const tokens = await login(user);
    await Session.updateOne({}, { $set: { revokedAt: new Date() } });
    expect((await getSession(tokens)).status).toBe(401);
  });
});

describe('CSRF protection', () => {
  beforeEach(async () => {
    await User.deleteMany({});
    await Session.deleteMany({});
  });

  it('requires the CSRF token on state-changing requests', async () => {
    const user = await makeUser();
    const tokens = await login(user);

    const missing = await logoutAll(tokens);
    expect(missing.status).toBe(403);
    expect(missing.body.error.code).toBe('CSRF_TOKEN_INVALID');

    const wrong = await logoutAll(tokens, 'not-the-token');
    expect(wrong.status).toBe(403);
    expect(await Session.countDocuments({ revokedAt: null })).toBe(1);

    const ok = await logoutAll(tokens, tokens.csrf);
    expect(ok.status).toBe(200);
    expect(await Session.countDocuments({ revokedAt: null })).toBe(0);
  });

  it("does not accept another session's CSRF token", async () => {
    const user = await makeUser();
    const first = await login(user);
    const second = await login(user);

    const res = await logoutAll(first, second.csrf);
    expect(res.status).toBe(403);
    expect(await Session.countDocuments({ revokedAt: null })).toBe(2);
  });
});

describe('refresh', () => {
  beforeEach(async () => {
    await User.deleteMany({});
    await Session.deleteMany({});
  });

  it('rotates both tokens and retires the old ones', async () => {
    const user = await makeUser();
    const first = await login(user);

    const res = await refresh(first);
    expect(res.status).toBe(200);

    const second = tokensFrom(res, 'storefront');
    expect(second.access).toBeTruthy();
    expect(second.access).not.toBe(first.access);
    expect(second.refresh).not.toBe(first.refresh);
    expect(res.body.data.csrfToken).toBe(first.csrf);

    expect((await getSession(first)).status).toBe(401);
    expect((await getSession(second)).status).toBe(200);
  });

  it('answers a replay inside the grace window with a retry and revokes nothing', async () => {
    const user = await makeUser();
    const first = await login(user);
    const second = tokensFrom(await refresh(first), 'storefront');

    const replay = await refresh(first);
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe('REFRESH_RETRY');
    expect(replay.headers['set-cookie']).toBeUndefined();
    expect((await getSession(second)).status).toBe(200);
  });

  it('revokes the whole session when a retired token is replayed after the grace window', async () => {
    const user = await makeUser();
    const first = await login(user);
    const second = tokensFrom(await refresh(first), 'storefront');

    await Session.updateOne(
      { userId: user._id },
      { $set: { 'retiredRefreshTokens.0.retiredAt': new Date(Date.now() - 60000) } }
    );

    const replay = await refresh(first);
    expect(replay.status).toBe(401);

    const stored = await Session.findOne({ userId: user._id });
    expect(stored.revokedAt).toBeInstanceOf(Date);
    expect(stored.revokedReason).toBe('refresh_token_reuse');
    expect((await getSession(second)).status).toBe(401);
    expect((await refresh(second)).status).toBe(401);
  });

  it('treats a token from two rotations ago as reuse, even inside the grace window', async () => {
    const user = await makeUser();
    const first = await login(user);
    const second = tokensFrom(await refresh(first), 'storefront');
    const third = tokensFrom(await refresh(second), 'storefront');

    const replay = await refresh(first);
    expect(replay.status).toBe(401);
    expect((await Session.findOne({ userId: user._id })).revokedReason).toBe('refresh_token_reuse');
    expect((await getSession(third)).status).toBe(401);
  });

  it('gives exactly one success and one retry for simultaneous refreshes with one token', async () => {
    const user = await makeUser();
    const first = await login(user);

    const results = await Promise.all([refresh(first), refresh(first)]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);

    const winner = results.find((result) => result.status === 200);
    expect((await getSession(tokensFrom(winner, 'storefront'))).status).toBe(200);
    expect((await Session.findOne({ userId: user._id })).revokedAt).toBeUndefined();
  });

  it('refuses to refresh when idle time or absolute time has run out, or the account is suspended', async () => {
    const idleUser = await makeUser();
    const idleTokens = await login(idleUser);
    await Session.updateOne({ userId: idleUser._id }, { $set: { idleExpiresAt: new Date(Date.now() - 1000) } });
    expect((await refresh(idleTokens)).status).toBe(401);

    const absoluteUser = await makeUser();
    const absoluteTokens = await login(absoluteUser);
    await Session.updateOne(
      { userId: absoluteUser._id },
      { $set: { absoluteExpiresAt: new Date(Date.now() - 1000) } }
    );
    expect((await refresh(absoluteTokens)).status).toBe(401);

    const suspendedUser = await makeUser();
    const suspendedTokens = await login(suspendedUser);
    await User.updateOne({ _id: suspendedUser._id }, { $set: { status: 'suspended' } });
    expect((await refresh(suspendedTokens)).status).toBe(401);
  });

  it('needs an allowed origin and a refresh cookie, and an access token is no substitute', async () => {
    const user = await makeUser();
    const tokens = await login(user);
    const url = '/api/v1/auth/refresh';

    const noOrigin = await request(app).post(url).set('Cookie', cookieHeader(tokens));
    expect(noOrigin.status).toBe(403);

    const noCookie = await request(app).post(url).set(asPortal('storefront'));
    expect(noCookie.status).toBe(401);

    const accessAsRefresh = await request(app)
      .post(url)
      .set(asPortal('storefront'))
      .set('Cookie', `ovs_storefront_refresh=${tokens.access}`);
    expect(accessAsRefresh.status).toBe(401);

    expect((await refresh(tokens, { portal: 'vendor', namedFor: 'vendor' })).status).toBe(401);
    expect((await getSession(tokens)).status).toBe(200);
  });
});

describe('logout', () => {
  beforeEach(async () => {
    await User.deleteMany({});
    await Session.deleteMany({});
  });

  it('revokes the session and clears the cookies', async () => {
    const user = await makeUser();
    const tokens = await login(user);

    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set(asPortal('storefront'))
      .set('Cookie', cookieHeader(tokens));
    expect(res.status).toBe(200);

    const lines = res.headers['set-cookie'];
    expect(lines.some((line) => line.startsWith('ovs_storefront_access=;'))).toBe(true);
    expect(lines.some((line) => line.startsWith('ovs_storefront_refresh=;'))).toBe(true);

    expect((await getSession(tokens)).status).toBe(401);
    expect((await refresh(tokens)).status).toBe(401);
    expect((await Session.findOne({ userId: user._id })).revokedReason).toBe('logout');
  });

  it('still succeeds when there are no cookies at all', async () => {
    const res = await request(app).post('/api/v1/auth/logout').set(asPortal('storefront'));
    expect(res.status).toBe(200);
  });

  it("logs a user out everywhere without touching anyone else's sessions", async () => {
    const first = await makeUser();
    const other = await makeUser();
    const a = await login(first);
    const b = await login(first);
    const c = await login(other);

    expect((await logoutAll(a, a.csrf)).status).toBe(200);
    expect((await getSession(a)).status).toBe(401);
    expect((await getSession(b)).status).toBe(401);
    expect((await getSession(c)).status).toBe(200);
  });
});

describe('session lifetimes', () => {
  beforeEach(async () => {
    await User.deleteMany({});
    await Session.deleteMany({});
  });

  it('follows the lifetime table for every role', async () => {
    const table = [
      ['customer', 'storefront', 14 * DAY, 60 * DAY],
      ['vendor', 'vendor', 7 * DAY, 30 * DAY],
      ['rider', 'rider', 7 * DAY, 30 * DAY],
      ['agent', 'agent', 7 * DAY, 30 * DAY],
      ['staff', 'staff', 1 * DAY, 7 * DAY],
      ['admin', 'admin', 30 * 60, 12 * 60 * 60],
    ];

    for (const [role, portal, idleSeconds, absoluteSeconds] of table) {
      const user = await makeUser({ role });
      const { res } = await login(user, portal);
      expect(res.status).toBe(200);

      const stored = await Session.findOne({ userId: user._id });
      const created = stored.createdAt.getTime();
      expectNear(stored.idleExpiresAt.getTime() - created, idleSeconds * 1000);
      expectNear(stored.absoluteExpiresAt.getTime() - created, absoluteSeconds * 1000);
      expectNear(stored.accessExpiresAt.getTime() - created, 15 * 60 * 1000);
    }
  });
});