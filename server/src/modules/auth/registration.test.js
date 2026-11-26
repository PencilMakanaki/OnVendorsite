import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../app.js';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { User } from '../users/user.model.js';

const app = createApp();
const PASSWORD = 'a-long-test-password';
const URL = '/api/v1/auth/register';

function validBody(overrides = {}) {
  return {
    firstName: 'Ada',
    lastName: 'Obi',
    email: 'ada@example.com',
    phone: '08031234567',
    password: PASSWORD,
    passwordConfirmation: PASSWORD,
    acceptTerms: true,
    acceptPrivacy: true,
    ...overrides,
  };
}

const register = (body) => request(app).post(URL).send(body);

describe('POST /api/v1/auth/register', () => {
  beforeAll(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();
    await User.syncIndexes();
  });

  beforeEach(async () => {
    await User.deleteMany({});
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it('creates a pending customer and returns a neutral message', async () => {
    const res = await register(validBody({ email: '  Ada@Example.COM  ' }));
    expect(res.status).toBe(202);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.message).toBe('string');

    const user = await User.findOne({ email: 'ada@example.com' }).select('+passwordHash');
    expect(user).not.toBeNull();
    expect(user.role).toBe('customer');
    expect(user.status).toBe('pending_verification');
    expect(user.phone).toBe('+2348031234567');
    expect(user.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(user.policyVersion).toBe('draft-0');
    expect(user.termsAcceptedAt).toBeInstanceOf(Date);
    expect(user.privacyAcceptedAt).toBeInstanceOf(Date);
  });

  it('converts a local Nigerian phone number to international form', async () => {
    await register(validBody({ phone: '0803 123 4567' }));
    const user = await User.findOne();
    expect(user.phone).toBe('+2348031234567');
  });

  it('returns the identical response for a duplicate email and creates no second account', async () => {
    const first = await register(validBody());
    const second = await register(validBody({ firstName: 'Mallory', phone: '08099999999' }));

    expect(second.status).toBe(first.status);
    expect(second.body).toEqual(first.body);
    expect(await User.countDocuments()).toBe(1);

    const user = await User.findOne();
    expect(user.firstName).toBe('Ada');
  });

  it('treats an email that differs only by letter case as a duplicate', async () => {
    await register(validBody());
    const second = await register(validBody({ email: 'ADA@EXAMPLE.COM', phone: '08099999999' }));
    expect(second.status).toBe(202);
    expect(await User.countDocuments()).toBe(1);
  });

  it('returns the identical response for a duplicate phone number', async () => {
    const first = await register(validBody());
    const second = await register(validBody({ email: 'other@example.com' }));
    expect(second.status).toBe(first.status);
    expect(second.body).toEqual(first.body);
    expect(await User.countDocuments()).toBe(1);
  });

  it('rejects missing fields with a message for each', async () => {
    const res = await register({});
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(Object.keys(res.body.error.fields)).toEqual(
      expect.arrayContaining([
        'firstName',
        'lastName',
        'email',
        'phone',
        'password',
        'passwordConfirmation',
        'acceptTerms',
        'acceptPrivacy',
      ])
    );
  });

  it('rejects mismatched password confirmation', async () => {
    const res = await register(validBody({ passwordConfirmation: 'something-different-1' }));
    expect(res.status).toBe(400);
    expect(res.body.error.fields.passwordConfirmation).toBeDefined();
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects a password that is too short', async () => {
    const res = await register(validBody({ password: 'short', passwordConfirmation: 'short' }));
    expect(res.status).toBe(400);
    expect(res.body.error.fields.password).toBeDefined();
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects when terms or privacy are not accepted', async () => {
    const res = await register(validBody({ acceptTerms: false, acceptPrivacy: undefined }));
    expect(res.status).toBe(400);
    expect(res.body.error.fields.acceptTerms).toBeDefined();
    expect(res.body.error.fields.acceptPrivacy).toBeDefined();
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects unexpected fields such as role, status and permissions', async () => {
    const extras = [{ role: 'admin' }, { status: 'active' }, { permissions: ['payroll.run'] }];
    for (const extra of extras) {
      const res = await register(validBody(extra));
      expect(res.status).toBe(400);
      expect(res.body.error.fields._request).toBeDefined();
    }
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects non-text values such as injection objects', async () => {
    const attempts = [
      validBody({ email: { $gt: '' } }),
      validBody({ firstName: ['Ada'] }),
      validBody({ password: { $ne: null }, passwordConfirmation: { $ne: null } }),
    ];
    for (const body of attempts) {
      const res = await register(body);
      expect(res.status).toBe(400);
    }
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects malformed JSON', async () => {
    const res = await request(app)
      .post(URL)
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('rejects an oversized request body', async () => {
    const res = await register(validBody({ firstName: 'x'.repeat(20000) }));
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('never echoes the password in any response', async () => {
    const secret = 'zebra-quantum-7391-unique';

    const failed = await register(
      validBody({ password: secret, passwordConfirmation: `${secret}-different` })
    );
    expect(failed.status).toBe(400);
    expect(JSON.stringify(failed.body)).not.toContain(secret);

    const succeeded = await register(
      validBody({ password: secret, passwordConfirmation: secret })
    );
    expect(succeeded.status).toBe(202);
    expect(JSON.stringify(succeeded.body)).not.toContain(secret);
  });

  it('rejects names with unsafe characters', async () => {
    const res = await register(validBody({ firstName: '<script>alert(1)</script>' }));
    expect(res.status).toBe(400);
    expect(res.body.error.fields.firstName).toBeDefined();
  });

  it('returns a JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});