import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { User } from './user.model.js';
import { PERMISSIONS, DEFAULT_PERMISSIONS_BY_ROLE } from './permissions.js';

let counter = 0;

function buildUser(overrides = {}) {
  counter += 1;
  return {
    email: `person${counter}@example.com`,
    firstName: 'Test',
    lastName: 'Person',
    passwordHash: 'not-a-real-hash',
    role: 'customer',
    ...overrides,
  };
}

describe('User model', () => {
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

  it('creates a valid customer with safe defaults', async () => {
    const user = await User.create(buildUser({ email: 'Ada@Example.com' }));
    expect(user.email).toBe('ada@example.com');
    expect(user.status).toBe('pending_verification');
    expect(user.permissions).toEqual([]);
    expect(user.createdAt).toBeInstanceOf(Date);
  });

  it('requires email, first name, last name, password hash and role', async () => {
    const error = await new User({}).validate().catch((e) => e);
    expect(Object.keys(error.errors)).toEqual(
      expect.arrayContaining(['email', 'firstName', 'lastName', 'passwordHash', 'role'])
    );
  });

  it('rejects an unknown role', async () => {
    await expect(new User(buildUser({ role: 'superhero' })).validate()).rejects.toThrow();
  });

  it('rejects a badly formed email', async () => {
    await expect(new User(buildUser({ email: 'not-an-email' })).validate()).rejects.toThrow();
  });

  it('rejects a duplicate email regardless of letter case', async () => {
    await User.create(buildUser({ email: 'Ada@Example.com' }));
    await expect(User.create(buildUser({ email: 'ada@example.com' }))).rejects.toMatchObject({
      code: 11000,
    });
  });

  it('allows several users with no phone but rejects a duplicate phone', async () => {
    await User.create(buildUser());
    await User.create(buildUser());
    await User.create(buildUser({ phone: '+2348012345678' }));
    await expect(User.create(buildUser({ phone: '+2348012345678' }))).rejects.toMatchObject({
      code: 11000,
    });
  });

  it('rejects a phone number that is not in international format', async () => {
    await expect(new User(buildUser({ phone: '08012345678' })).validate()).rejects.toThrow();
  });

  it('rejects permissions on a customer account', async () => {
    const error = await new User(buildUser({ role: 'customer', permissions: ['vendors.view'] }))
      .validate()
      .catch((e) => e);
    expect(error.errors.permissions).toBeDefined();
  });

  it('accepts valid permissions on a staff account and rejects unknown ones', async () => {
    await expect(
      new User(buildUser({ role: 'staff', permissions: ['vendors.view', 'orders.view'] })).validate()
    ).resolves.toBeUndefined();

    await expect(
      new User(buildUser({ role: 'staff', permissions: ['not.a.permission'] })).validate()
    ).rejects.toThrow();
  });

  it('never returns passwordHash by default or in JSON', async () => {
    const created = await User.create(buildUser());
    expect(created.toJSON()).not.toHaveProperty('passwordHash');

    const found = await User.findById(created._id);
    expect(found.passwordHash).toBeUndefined();

    const withHash = await User.findById(created._id).select('+passwordHash');
    expect(withHash.passwordHash).toBe('not-a-real-hash');
  });
});

describe('default permissions', () => {
  it('gives admins every permission and customers none', () => {
    expect(DEFAULT_PERMISSIONS_BY_ROLE.admin).toEqual(PERMISSIONS);
    expect(DEFAULT_PERMISSIONS_BY_ROLE.customer).toEqual([]);
  });
});