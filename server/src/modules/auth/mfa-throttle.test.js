import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { LoginThrottle } from './login-throttle.model.js';
import {
  reserveLoginAttempt,
  reserveMfaAttempt,
  clearMfaThrottle,
  mfaThrottleKey,
  throttleKey,
} from './login-throttle.service.js';

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await LoginThrottle.syncIndexes();
});

beforeEach(async () => {
  await LoginThrottle.deleteMany({});
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

describe('MFA failure counter', () => {
  it('follows the same schedule as logins: two free failures, then a lock', async () => {
    const first = await reserveMfaAttempt('user-a');
    expect(first).toMatchObject({ allowed: true, failures: 1, retryAfterSeconds: 0 });

    const second = await reserveMfaAttempt('user-a');
    expect(second).toMatchObject({ allowed: true, failures: 2, retryAfterSeconds: 0 });

    const third = await reserveMfaAttempt('user-a');
    expect(third.allowed).toBe(true);
    expect(third.failures).toBe(3);
    expect(third.retryAfterSeconds).toBeGreaterThanOrEqual(14);
    expect(third.retryAfterSeconds).toBeLessThanOrEqual(15);

    const fourth = await reserveMfaAttempt('user-a');
    expect(fourth.allowed).toBe(false);
    expect(fourth.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it('is separate from the login counter, in both directions', async () => {
    for (let n = 1; n <= 3; n += 1) await reserveMfaAttempt('same-id');
    const login = await reserveLoginAttempt('same-id');
    expect(login).toMatchObject({ allowed: true, failures: 1, retryAfterSeconds: 0 });

    for (let n = 1; n <= 3; n += 1) await reserveLoginAttempt('other-id');
    const mfa = await reserveMfaAttempt('other-id');
    expect(mfa).toMatchObject({ allowed: true, failures: 1, retryAfterSeconds: 0 });
  });

  it('starts again from zero once cleared', async () => {
    for (let n = 1; n <= 3; n += 1) await reserveMfaAttempt('user-b');
    expect((await reserveMfaAttempt('user-b')).allowed).toBe(false);

    await clearMfaThrottle('user-b');
    const again = await reserveMfaAttempt('user-b');
    expect(again).toMatchObject({ allowed: true, failures: 1, retryAfterSeconds: 0 });
  });

  it('stores only a keyed hash, different from the login key', async () => {
    await reserveMfaAttempt('user-xyz');

    const doc = await LoginThrottle.findOne({ key: mfaThrottleKey('user-xyz') }).lean();
    expect(doc.key).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(doc)).not.toContain('user-xyz');
    expect(mfaThrottleKey('user-xyz')).not.toBe(throttleKey('user-xyz'));
  });
});