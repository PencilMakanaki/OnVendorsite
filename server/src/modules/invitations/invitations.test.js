'EOF'
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { generate, generateSecret } from 'otplib';
import { createApp } from '../../app.js';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { DEFAULT_RATE_LIMITS } from '../../config/rate-limits.js';
import { getEmailProvider } from '../../providers/email/index.js';
import { INVITATION_SUBJECT, MFA_RESET_SUBJECT } from '../notifications/notifications.service.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { DEFAULT_PERMISSIONS_BY_ROLE } from '../users/permissions.js';
import { Session } from '../auth/session.model.js';
import { LoginThrottle } from '../auth/login-throttle.model.js';
import { createSession } from '../auth/session.service.js';
import { csrfTokenFor, hashToken, generateToken } from '../auth/tokens.js';
import { encryptSecret } from '../auth/mfa-crypto.js';
import { hashPassword } from '../auth/password.service.js';
import { reserveMfaAttempt, mfaThrottleKey } from '../auth/login-throttle.service.js';
import { resetMfaForUser } from '../auth/mfa-reset.service.js';
import { Invitation } from './invitation.model.js';
import { createInvitation, createFirstAdminInvitation } from './invitation.service.js';

const app = createApp();
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'a-long-test-password';
const NEW_PASSWORD = 'a-brand-new-password-42';
const DAY = 24 * 60 * 60 * 1000;

let passwordHash;
let counter = 0;

const asPortal = (portal) => ({ Origin: ORIGIN, 'X-Portal': portal });

async function makeUser(overrides = {}) {
  counter += 1;
  return User.create({
    email: `person${counter}@example.com`,
    firstName: 'Test',
    lastName: 'Person',
    passwordHash,
    role: 'customer',
    status: 'active',
    ...overrides,
  });
}

const makeStaff = (permissions = []) => makeUser({ role: 'staff', permissions });

// A user with MFA already switched on and a known secret.
async function makeAdmin(permissions = [...DEFAULT_PERMISSIONS_BY_ROLE.admin]) {
  const secret = generateSecret();
  const user = await makeUser({ role: 'admin', permissions });
  await User.updateOne(
    { _id: user._id },
    { $set: { mfaEnabled: true, mfaSecretEnc: encryptSecret(secret, user._id) } }
  );
  return { user: await User.findById(user._id), secret };
}

// A complete session made directly, so these tests do not repeat the MFA login.
async function sessionFor(user, portal) {
  const { session, accessToken, refreshToken } = await createSession({ user, portal });
  return { portal, access: accessToken, refresh: refreshToken, csrf: csrfTokenFor(String(session._id)) };
}

const cookieHeader = (tokens) =>
  `ovs_${tokens.portal}_access=${tokens.access}; ovs_${tokens.portal}_refresh=${tokens.refresh}`;

function post(tokens, path, body, options = {}) {
  const csrf = 'csrf' in options ? options.csrf : tokens.csrf;
  let req = request(app)
    .post(`/api/v1/invitations${path}`)
    .set(asPortal(tokens.portal))
    .set('Cookie', cookieHeader(tokens));
  if (csrf) req = req.set('X-CSRF-Token', csrf);
  return req.send(body);
}

const get = (tokens, path = '') =>
  request(app)
    .get(`/api/v1/invitations${path}`)
    .set(asPortal(tokens.portal))
    .set('Cookie', cookieHeader(tokens));

const accept = (body) => request(app).post('/api/v1/invitations/accept').send(body);

const acceptBody = (token, overrides = {}) => ({
  token,
  password: NEW_PASSWORD,
  passwordConfirmation: NEW_PASSWORD,
  acceptTerms: true,
  acceptPrivacy: true,
  ...overrides,
});

const inviteBody = (overrides = {}) => ({
  email: 'new.person@example.com',
  firstName: 'New',
  lastName: 'Person',
  role: 'staff',
  permissions: [],
  ...overrides,
});

const loginAs = (email, password, portal) =>
  request(app).post('/api/v1/auth/login').set(asPortal(portal)).send({ email, password });

const emailsTo = (address, subject) =>
  getEmailProvider().sent.filter((m) => m.to === address && m.subject === subject);

const tokenFromEmail = (mail) => /#token=([A-Za-z0-9_-]+)/.exec(mail.text)?.[1];

const resetStep = (userId) => User.updateOne({ _id: userId }, { $set: { mfaLastTimeStep: 0 } });

async function wrongCode(secret) {
  const now = Math.floor(Date.now() / 1000);
  const valid = new Set([
    await generate({ secret, epoch: now - 30 }),
    await generate({ secret, epoch: now }),
    await generate({ secret, epoch: now + 30 }),
  ]);
  for (let n = 100000; n < 1000000; n += 1) {
    if (!valid.has(String(n))) return String(n);
  }
  return '000000';
}

function expectNear(actual, expected) {
  expect(Math.abs(actual - expected)).toBeLessThan(10000);
}

function directInvitation(overrides = {}) {
  counter += 1;
  return Invitation.create({
    email: `direct${counter}@example.com`,
    firstName: 'Direct',
    lastName: 'Invite',
    role: 'staff',
    tokenHash: hashToken(generateToken()),
    source: 'user',
    expiresAt: new Date(Date.now() + 7 * DAY),
    ...overrides,
  });
}

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await User.syncIndexes();
  await Session.syncIndexes();
  await Invitation.syncIndexes();
  await LoginThrottle.syncIndexes();
  await RateLimitCounter.syncIndexes();
  passwordHash = await hashPassword(PASSWORD);
});

beforeEach(async () => {
  await User.deleteMany({});
  await Session.deleteMany({});
  await Invitation.deleteMany({});
  await LoginThrottle.deleteMany({});
  await RateLimitCounter.deleteMany({});
  getEmailProvider().clear();
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

describe('the first-admin command logic', () => {
  it('creates an invitation, not an account, with a one-time fragment link', async () => {
    const result = await createFirstAdminInvitation({
      email: 'First.Admin@Example.com',
      firstName: 'First',
      lastName: 'Admin',
    });

    expect(result.status).toBe('ok');
    expect(await User.countDocuments()).toBe(0);
    expect(result.link).toBe(`http://localhost:5173/accept-invitation#token=${result.token}`);
    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const stored = await Invitation.findOne().select('+tokenHash');
    expect(stored.email).toBe('first.admin@example.com');
    expect(stored.role).toBe('admin');
    expect(stored.source).toBe('server_command');
    expect(stored.permissions).toEqual([...DEFAULT_PERMISSIONS_BY_ROLE.admin]);
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.tokenHash).not.toContain(result.token);
    expectNear(stored.expiresAt.getTime() - stored.createdAt.getTime(), 48 * 60 * 60 * 1000);
    expect(getEmailProvider().sent).toHaveLength(0);
  });

  it('refuses when an active administrator already exists', async () => {
    await makeUser({ role: 'admin', status: 'active' });
    const result = await createFirstAdminInvitation({
      email: 'second@example.com',
      firstName: 'Second',
      lastName: 'Admin',
    });
    expect(result.status).toBe('admin_exists');
    expect(await Invitation.countDocuments()).toBe(0);
  });

  it('refuses an email that already has an account, and bad input', async () => {
    const existing = await makeUser();
    const taken = await createFirstAdminInvitation({
      email: existing.email,
      firstName: 'A',
      lastName: 'B',
    });
    expect(taken.status).toBe('email_in_use');

    for (const input of [
      { email: 'not-an-email', firstName: 'A', lastName: 'B' },
      { email: 'a@example.com', firstName: '', lastName: 'B' },
      { email: 'a@example.com', firstName: 'A' },
      { email: 'a@example.com', firstName: 'A', lastName: 'B', role: 'admin' },
    ]) {
      expect((await createFirstAdminInvitation(input)).status).toBe('invalid');
    }
    expect(await Invitation.countDocuments()).toBe(0);
  });

  it('keeps only the newest invitation for an email alive', async () => {
    const input = { email: 'first@example.com', firstName: 'First', lastName: 'Admin' };
    const first = await createFirstAdminInvitation(input);
    const second = await createFirstAdminInvitation(input);
    expect(second.status).toBe('ok');

    expect(await Invitation.countDocuments({ email: input.email, live: true })).toBe(1);
    expect((await accept(acceptBody(first.token))).status).toBe(400);
    expect((await accept(acceptBody(second.token))).status).toBe(201);
  });
});

describe('creating invitations', () => {
  it('lets staff with the permission invite staff, by email, with a hashed token', async () => {
    const inviter = await makeStaff(['staff.invite', 'vendors.view', 'orders.view']);
    const tokens = await sessionFor(inviter, 'staff');

    const res = await post(
      tokens,
      '',
      inviteBody({ firstName: 'Ngozi', permissions: ['vendors.view'] })
    );
    expect(res.status).toBe(201);
    expect(res.body.data.emailSent).toBe(true);
    expect(res.body.data.invitation).toMatchObject({
      email: 'new.person@example.com',
      role: 'staff',
      permissions: ['vendors.view'],
      status: 'live',
    });

    const mails = emailsTo('new.person@example.com', INVITATION_SUBJECT);
    expect(mails).toHaveLength(1);
    const token = tokenFromEmail(mails[0]);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(mails[0].text).toContain('Ngozi');
    expect(mails[0].text).toContain('7 days');

    const text = JSON.stringify(res.body);
    expect(text).not.toContain(token);
    expect(text).not.toContain('tokenHash');
    expect(text).not.toContain('accept-invitation');

    const stored = await Invitation.findOne({ email: 'new.person@example.com' }).select('+tokenHash');
    expect(stored.tokenHash).toBe(hashToken(token));
    expect(stored.source).toBe('user');
    expect(String(stored.invitedBy)).toBe(String(inviter._id));
    expectNear(stored.expiresAt.getTime() - stored.createdAt.getTime(), 7 * DAY);
  });

  it('refuses people without the right role or permission', async () => {
    const none = await request(app)
      .post('/api/v1/invitations')
      .set(asPortal('staff'))
      .send(inviteBody());
    expect(none.status).toBe(401);

    const plain = await sessionFor(await makeStaff(['vendors.view']), 'staff');
    expect((await post(plain, '', inviteBody())).status).toBe(403);

    const forStaffOnly = await sessionFor(await makeStaff(['staff.invite']), 'staff');
    const agent = await post(forStaffOnly, '', inviteBody({ role: 'agent' }));
    expect(agent.status).toBe(403);
    expect(agent.body.error.code).toBe('FORBIDDEN');

    const customer = await sessionFor(await makeUser(), 'storefront');
    expect((await post(customer, '', inviteBody())).status).toBe(403);

    expect(await Invitation.countDocuments()).toBe(0);
  });

  it('refuses to grant permissions the inviter does not hold', async () => {
    const tokens = await sessionFor(await makeStaff(['staff.invite', 'vendors.view']), 'staff');

    const res = await post(tokens, '', inviteBody({ permissions: ['payroll.run'] }));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(JSON.stringify(res.body)).not.toContain('payroll');
    expect(await Invitation.countDocuments()).toBe(0);
  });

  it('needs the admin role, the permission and a current code to invite an administrator', async () => {
    const staffWithPermission = await sessionFor(
      await makeStaff(['admins.invite', 'staff.invite']),
      'staff'
    );
    expect((await post(staffWithPermission, '', inviteBody({ role: 'admin', code: '123456' }))).status).toBe(403);

    const reduced = DEFAULT_PERMISSIONS_BY_ROLE.admin.filter((name) => name !== 'admins.invite');
    const { user: noPermission } = await makeAdmin(reduced);
    const noPermissionTokens = await sessionFor(noPermission, 'admin');
    expect((await post(noPermissionTokens, '', inviteBody({ role: 'admin', code: '123456' }))).status).toBe(403);

    const { user: admin, secret } = await makeAdmin();
    const tokens = await sessionFor(admin, 'admin');

    const missing = await post(tokens, '', inviteBody({ role: 'admin' }));
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_FAILED');
    expect(missing.body.error.fields.code).toBeDefined();

    const wrong = await post(tokens, '', inviteBody({ role: 'admin', code: await wrongCode(secret) }));
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('INVALID_MFA_CODE');
    expect(await Invitation.countDocuments()).toBe(0);

    await resetStep(admin._id);
    const code = await generate({ secret });
    const ok = await post(
      tokens,
      '',
      inviteBody({ role: 'admin', permissions: ['vendors.view'], code })
    );
    expect(ok.status).toBe(201);
    expect(ok.body.data.invitation.role).toBe('admin');
    const stored = await Invitation.findOne({ email: 'new.person@example.com' });
    expectNear(stored.expiresAt.getTime() - stored.createdAt.getTime(), 48 * 60 * 60 * 1000);
    expect(emailsTo('new.person@example.com', INVITATION_SUBJECT)[0].text).toContain('48 hours');

    const replay = await post(tokens, '', inviteBody({ email: 'other@example.com', role: 'admin', code }));
    expect(replay.status).toBe(400);
    expect(replay.body.error.code).toBe('INVALID_MFA_CODE');
    expect(await Invitation.countDocuments()).toBe(1);
  });

  it('refuses an email that already has an account', async () => {
    const existing = await makeUser();
    const tokens = await sessionFor(await makeStaff(['staff.invite']), 'staff');

    const res = await post(tokens, '', inviteBody({ email: existing.email }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_IN_USE');
    expect(await Invitation.countDocuments()).toBe(0);
  });

  it('rejects badly shaped requests', async () => {
    const tokens = await sessionFor(await makeStaff(['staff.invite', 'agents.invite']), 'staff');

    const bad = [
      {},
      inviteBody({ role: 'customer' }),
      inviteBody({ role: 'superhero' }),
      inviteBody({ permissions: 'vendors.view' }),
      inviteBody({ permissions: ['made.up'] }),
      inviteBody({ permissions: ['vendors.view', 'vendors.view'] }),
      inviteBody({ role: 'agent', permissions: ['vendors.view'] }),
      inviteBody({ email: { $gt: '' } }),
      inviteBody({ email: 'not-an-email' }),
      inviteBody({ extra: true }),
      inviteBody({ role: 'admin', code: '12' }),
    ];
    for (const body of bad) {
      const res = await post(tokens, '', body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect(await Invitation.countDocuments()).toBe(0);
  });

  it('needs the security token', async () => {
    const tokens = await sessionFor(await makeStaff(['staff.invite']), 'staff');
    const res = await post(tokens, '', inviteBody(), { csrf: undefined });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_TOKEN_INVALID');
  });
});

describe('listing and revoking', () => {
  it('lists invitations with their status, to people who may see them, and no secrets', async () => {
    await directInvitation();
    await directInvitation({ usedAt: new Date(), live: false });
    await directInvitation({ revokedAt: new Date(), live: false });
    await directInvitation({ expiresAt: new Date(Date.now() - 1000) });

    const viewer = await sessionFor(await makeStaff(['invitations.view']), 'staff');
    const res = await get(viewer);
    expect(res.status).toBe(200);
    expect(res.body.data.invitations.map((item) => item.status).sort()).toEqual([
      'expired',
      'live',
      'revoked',
      'used',
    ]);

    const text = JSON.stringify(res.body);
    expect(text).not.toContain('tokenHash');
    expect(text).not.toContain('token');

    const other = await sessionFor(await makeStaff(['vendors.view']), 'staff');
    expect((await get(other)).status).toBe(403);
  });

  it('revokes once, kills the token, and treats unknown ids as not found', async () => {
    const created = await createInvitation({
      email: 'later@example.com',
      firstName: 'Later',
      lastName: 'Person',
      role: 'staff',
    });
    const id = String(created.invitation._id);

    const plain = await sessionFor(await makeStaff(['invitations.view']), 'staff');
    expect((await post(plain, `/${id}/revoke`, {})).status).toBe(403);

    const tokens = await sessionFor(await makeStaff(['invitations.revoke']), 'staff');
    const res = await post(tokens, `/${id}/revoke`, {});
    expect(res.status).toBe(200);

    const stored = await Invitation.findById(id);
    expect(stored.live).toBe(false);
    expect(stored.revokedAt).toBeInstanceOf(Date);
    expect((await accept(acceptBody(created.token))).status).toBe(400);

    expect((await post(tokens, `/${id}/revoke`, {})).status).toBe(404);
    expect((await post(tokens, '/nonsense/revoke', {})).status).toBe(404);
    expect((await post(tokens, `/${new mongoose.Types.ObjectId()}/revoke`, {})).status).toBe(404);
  });
});

describe('accepting an invitation', () => {
  it('creates an active, verified account that is forced into MFA enrolment', async () => {
    const created = await createInvitation({
      email: 'new.staff@example.com',
      firstName: 'New',
      lastName: 'Staff',
      role: 'staff',
      permissions: ['vendors.view'],
    });

    const res = await accept(acceptBody(created.token));
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);

    const user = await User.findOne({ email: 'new.staff@example.com' }).select('+passwordHash');
    expect(user.role).toBe('staff');
    expect(user.status).toBe('active');
    expect(user.permissions).toEqual(['vendors.view']);
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
    expect(user.termsAcceptedAt).toBeInstanceOf(Date);
    expect(user.policyVersion).toBe('draft-0');
    expect(user.mfaEnabled).toBe(false);
    expect(user.passwordHash.startsWith('$argon2id$')).toBe(true);

    const used = await Invitation.findById(created.invitation._id);
    expect(used.live).toBe(false);
    expect(used.usedAt).toBeInstanceOf(Date);

    const login = await loginAs('new.staff@example.com', NEW_PASSWORD, 'staff');
    expect(login.status).toBe(200);
    expect(login.body.data.mfa).toMatchObject({ stage: 'pending', enrolled: false, required: true });
    expect((await loginAs('new.staff@example.com', NEW_PASSWORD, 'storefront')).status).toBe(401);
  });

  it('works only once', async () => {
    const created = await createInvitation({
      email: 'once@example.com',
      firstName: 'Once',
      lastName: 'Only',
      role: 'agent',
    });

    expect((await accept(acceptBody(created.token))).status).toBe(201);

    const again = await accept(acceptBody(created.token, { password: 'another-long-password-9', passwordConfirmation: 'another-long-password-9' }));
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('INVALID_INVITATION');
    expect(await User.countDocuments({ email: 'once@example.com' })).toBe(1);
  });

  it('refuses expired, unknown and badly shaped tokens', async () => {
    const created = await createInvitation({
      email: 'late@example.com',
      firstName: 'Late',
      lastName: 'Person',
      role: 'staff',
    });
    await Invitation.updateOne({ _id: created.invitation._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    const expired = await accept(acceptBody(created.token));
    const unknown = await accept(acceptBody('a'.repeat(43)));
    expect(expired.status).toBe(400);
    expect(unknown.status).toBe(400);
    expect(expired.body).toEqual(unknown.body);
    expect(expired.body.error.code).toBe('INVALID_INVITATION');

    const short = await accept(acceptBody('abc'));
    expect(short.status).toBe(400);
    expect(short.body.error.code).toBe('VALIDATION_FAILED');

    const injection = await accept(acceptBody({ $ne: null }));
    expect(injection.status).toBe(400);
    expect(await User.countDocuments()).toBe(0);
  });

  it('creates exactly one account when two requests arrive at once', async () => {
    const created = await createInvitation({
      email: 'race@example.com',
      firstName: 'Race',
      lastName: 'Person',
      role: 'staff',
    });

    const results = await Promise.all([
      accept(acceptBody(created.token)),
      accept(acceptBody(created.token)),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 400]);
    expect(await User.countDocuments({ email: 'race@example.com' })).toBe(1);
  });

  it('enforces the password rules without using up the invitation', async () => {
    const created = await createInvitation({
      email: 'rules@example.com',
      firstName: 'Rules',
      lastName: 'Person',
      role: 'staff',
    });

    const bad = [
      acceptBody(created.token, { password: 'short', passwordConfirmation: 'short' }),
      acceptBody(created.token, { passwordConfirmation: 'something-different-1' }),
      acceptBody(created.token, { acceptTerms: false }),
      acceptBody(created.token, { acceptPrivacy: undefined }),
      acceptBody(created.token, { extra: true }),
    ];
    for (const body of bad) {
      const res = await accept(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }

    expect((await Invitation.findById(created.invitation._id)).live).toBe(true);
    expect(await User.countDocuments()).toBe(0);
    expect((await accept(acceptBody(created.token))).status).toBe(201);
  });

  it('is blocked, and the invitation survives, if the email got an account in the meantime', async () => {
    const created = await createInvitation({
      email: 'taken@example.com',
      firstName: 'Taken',
      lastName: 'Person',
      role: 'staff',
    });
    await makeUser({ email: 'taken@example.com' });

    const res = await accept(acceptBody(created.token));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INVITATION');

    const stored = await Invitation.findById(created.invitation._id);
    expect(stored.live).toBe(true);
    expect(stored.usedAt).toBeUndefined();
    expect(await User.countDocuments({ email: 'taken@example.com' })).toBe(1);
    expect((await User.findOne({ email: 'taken@example.com' })).role).toBe('customer');
  });

  it('never echoes the password or the token', async () => {
    const secret = 'zebra-quantum-7391-unique-invite';
    const created = await createInvitation({
      email: 'quiet@example.com',
      firstName: 'Quiet',
      lastName: 'Person',
      role: 'staff',
    });

    const failed = await accept(acceptBody(created.token, { password: secret, passwordConfirmation: `${secret}-x` }));
    const done = await accept(acceptBody(created.token, { password: secret, passwordConfirmation: secret }));
    expect(failed.status).toBe(400);
    expect(done.status).toBe(201);

    for (const res of [failed, done]) {
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(secret);
      expect(text).not.toContain(created.token);
    }
    expect(JSON.stringify(getEmailProvider().sent)).not.toContain(secret);
  });

  it('limits attempts per address', async () => {
    const limited = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, invitationAccept: { windowSeconds: 900, max: 2 } },
    });
    const send = () => request(limited).post('/api/v1/invitations/accept').send({});

    expect((await send()).status).toBe(400);
    expect((await send()).status).toBe(400);

    const blocked = await send();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('the MFA reset command logic', () => {
  it('clears MFA, revokes sessions and the counter, emails the owner and keeps the password', async () => {
    const secret = generateSecret();
    const staff = await makeStaff();
    await User.updateOne(
      { _id: staff._id },
      {
        $set: {
          mfaEnabled: true,
          mfaEnabledAt: new Date(),
          mfaSecretEnc: encryptSecret(secret, staff._id),
          mfaPendingSecretEnc: encryptSecret(generateSecret(), staff._id),
          mfaLastTimeStep: 5,
          mfaRecoveryCodeHashes: ['a'.repeat(64)],
        },
      }
    );
    await createSession({ user: staff, portal: 'staff' });
    await createSession({ user: staff, portal: 'staff' });
    for (let n = 1; n <= 3; n += 1) await reserveMfaAttempt(staff._id);

    const result = await resetMfaForUser(staff.email);
    expect(result).toMatchObject({ status: 'ok', role: 'staff', sessionsRevoked: 2 });

    const raw = await User.collection.findOne({ _id: staff._id });
    expect(raw.mfaEnabled).toBe(false);
    for (const name of ['mfaEnabledAt', 'mfaSecretEnc', 'mfaPendingSecretEnc', 'mfaLastTimeStep', 'mfaRecoveryCodeHashes']) {
      expect(raw[name]).toBeUndefined();
    }

    const sessions = await Session.find({ userId: staff._id });
    expect(sessions).toHaveLength(2);
    for (const session of sessions) expect(session.revokedReason).toBe('mfa_reset');
    expect(await LoginThrottle.countDocuments({ key: mfaThrottleKey(staff._id) })).toBe(0);

    const notices = emailsTo(staff.email, MFA_RESET_SUBJECT);
    expect(notices).toHaveLength(1);
    expect(notices[0].text).not.toContain(secret);

    const login = await loginAs(staff.email, PASSWORD, 'staff');
    expect(login.status).toBe(200);
    expect(login.body.data.mfa).toMatchObject({ stage: 'pending', enrolled: false, required: true });
  });

  it('changes nothing and sends nothing for an unknown email', async () => {
    const result = await resetMfaForUser('nobody@example.com');
    expect(result.status).toBe('not_found');
    expect(getEmailProvider().sent).toHaveLength(0);
  });
});