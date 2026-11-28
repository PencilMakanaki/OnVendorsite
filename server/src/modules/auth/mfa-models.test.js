import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { User } from '../users/user.model.js';
import { toPublicUser } from '../users/user.presenter.js';
import { Session } from './session.model.js';

let counter = 0;

function userData(overrides = {}) {
  counter += 1;
  return {
    email: `mfa${counter}@example.com`,
    firstName: 'Test',
    lastName: 'Person',
    passwordHash: 'not-a-real-hash',
    role: 'customer',
    status: 'active',
    ...overrides,
  };
}

function sessionData(overrides = {}) {
  counter += 1;
  return {
    userId: new mongoose.Types.ObjectId(),
    portal: 'storefront',
    accessTokenHash: `access-${counter}`,
    refreshTokenHash: `refresh-${counter}`,
    accessExpiresAt: new Date(Date.now() + 600000),
    idleExpiresAt: new Date(Date.now() + 600000),
    absoluteExpiresAt: new Date(Date.now() + 600000),
    ...overrides,
  };
}

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await User.syncIndexes();
  await Session.syncIndexes();
});

beforeEach(async () => {
  await User.deleteMany({});
  await Session.deleteMany({});
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

describe('MFA fields on users', () => {
  it('start switched off, with no secrets', async () => {
    const user = await User.create(userData());
    expect(user.mfaEnabled).toBe(false);
    expect(user.mfaEnabledAt).toBeUndefined();
    expect(user.mfaSecretEnc).toBeUndefined();
  });

  it('keep every secret field hidden from normal queries', async () => {
    const created = await User.create(
      userData({
        mfaEnabled: true,
        mfaSecretEnc: 'v1:secret',
        mfaPendingSecretEnc: 'v1:pending',
        mfaLastTimeStep: 12345,
        mfaRecoveryCodeHashes: ['a'.repeat(64)],
      })
    );

    const found = await User.findById(created._id);
    expect(found.mfaEnabled).toBe(true);
    expect(found.mfaSecretEnc).toBeUndefined();
    expect(found.mfaPendingSecretEnc).toBeUndefined();
    expect(found.mfaLastTimeStep).toBeUndefined();
    expect(found.mfaRecoveryCodeHashes).toBeUndefined();

    const withSecrets = await User.findById(created._id).select(
      '+mfaSecretEnc +mfaPendingSecretEnc +mfaLastTimeStep +mfaRecoveryCodeHashes'
    );
    expect(withSecrets.mfaSecretEnc).toBe('v1:secret');
    expect(withSecrets.mfaLastTimeStep).toBe(12345);
    expect(withSecrets.mfaRecoveryCodeHashes).toHaveLength(1);
  });

  it('never appear in JSON, even when they were loaded', async () => {
    const created = await User.create(
      userData({
        mfaEnabled: true,
        mfaSecretEnc: 'v1:secret',
        mfaPendingSecretEnc: 'v1:pending',
        mfaLastTimeStep: 12345,
        mfaRecoveryCodeHashes: ['a'.repeat(64)],
      })
    );
    const loaded = await User.findById(created._id).select(
      '+passwordHash +mfaSecretEnc +mfaPendingSecretEnc +mfaLastTimeStep +mfaRecoveryCodeHashes'
    );

    const json = JSON.parse(JSON.stringify(loaded));
    for (const name of [
      'passwordHash',
      'mfaSecretEnc',
      'mfaPendingSecretEnc',
      'mfaLastTimeStep',
      'mfaRecoveryCodeHashes',
    ]) {
      expect(json).not.toHaveProperty(name);
    }
    expect(json.mfaEnabled).toBe(true);
  });

  it('show browsers only whether MFA is on and whether it is required', async () => {
    const customer = await User.create(userData());
    const staff = await User.create(userData({ role: 'staff', mfaEnabled: true }));

    expect(toPublicUser(customer)).toMatchObject({ mfaEnabled: false, mfaRequired: false });
    expect(toPublicUser(staff)).toMatchObject({ mfaEnabled: true, mfaRequired: true });
    expect(Object.keys(toPublicUser(staff)).sort()).toEqual([
      'email',
      'firstName',
      'id',
      'lastName',
      'mfaEnabled',
      'mfaRequired',
      'permissions',
      'role',
    ]);
  });
});

describe('MFA stage on sessions', () => {
  it('defaults to complete, with no attempts counted, and rejects unknown stages', async () => {
    const session = await Session.create(sessionData());
    expect(session.mfaStage).toBe('complete');
    expect(session.mfaAttempts).toBe(0);

    await expect(new Session(sessionData({ mfaStage: 'weird' })).validate()).rejects.toThrow();
    const pending = await Session.create(
      sessionData({ mfaStage: 'pending', mfaDeadline: new Date(Date.now() + 600000) })
    );
    expect(pending.mfaStage).toBe('pending');
  });
});