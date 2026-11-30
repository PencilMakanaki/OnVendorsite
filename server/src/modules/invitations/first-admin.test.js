import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { User } from '../users/user.model.js';
import { Invitation } from './invitation.model.js';
import {
  createInvitation,
  createFirstAdminInvitation,
  acceptInvitation,
} from './invitation.service.js';

const PASSWORD = 'a-brand-new-password-42';

async function firstAdmin(email) {
  const result = await createFirstAdminInvitation({
    email,
    firstName: 'First',
    lastName: 'Admin',
  });
  expect(result.status).toBe('ok');
  return result;
}

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await User.syncIndexes();
  await Invitation.syncIndexes();
});

beforeEach(async () => {
  await User.deleteMany({});
  await Invitation.deleteMany({});
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

describe('first-admin invitations', () => {
  it('retires the other first-admin invitations when one is accepted', async () => {
    const a = await firstAdmin('a@example.com');
    const b = await firstAdmin('b@example.com');
    expect(await Invitation.countDocuments({ live: true })).toBe(2);

    const first = await acceptInvitation({ token: a.token, password: PASSWORD });
    expect(first.accepted).toBe(true);

    const other = await Invitation.findById(b.invitation._id);
    expect(other.live).toBe(false);
    expect(other.revokedAt).toBeInstanceOf(Date);

    const second = await acceptInvitation({ token: b.token, password: PASSWORD });
    expect(second.accepted).toBe(false);
    expect(await User.countDocuments({ role: 'admin' })).toBe(1);
  });

  it('is refused, and left alone, when an active administrator already exists', async () => {
    await User.create({
      email: 'existing-admin@example.com',
      firstName: 'Existing',
      lastName: 'Admin',
      passwordHash: 'not-a-real-hash',
      role: 'admin',
      status: 'active',
    });
    const stale = await createInvitation({
      email: 'late@example.com',
      firstName: 'Late',
      lastName: 'Admin',
      role: 'admin',
    });

    const result = await acceptInvitation({ token: stale.token, password: PASSWORD });
    expect(result.accepted).toBe(false);
    expect(await User.countDocuments({ email: 'late@example.com' })).toBe(0);
    expect((await Invitation.findById(stale.invitation._id)).live).toBe(true);
  });

  it('creates exactly one administrator when two first-admin invitations are accepted at once', async () => {
    const a = await firstAdmin('a@example.com');
    const b = await firstAdmin('b@example.com');

    const results = await Promise.all([
      acceptInvitation({ token: a.token, password: PASSWORD }),
      acceptInvitation({ token: b.token, password: PASSWORD }),
    ]);

    expect(results.filter((result) => result.accepted)).toHaveLength(1);
    expect(await User.countDocuments({ role: 'admin' })).toBe(1);
  });

  it('does not affect staff invitations', async () => {
    await User.create({
      email: 'existing-admin@example.com',
      firstName: 'Existing',
      lastName: 'Admin',
      passwordHash: 'not-a-real-hash',
      role: 'admin',
      status: 'active',
    });
    const staff = await createInvitation({
      email: 'new.staff@example.com',
      firstName: 'New',
      lastName: 'Staff',
      role: 'staff',
    });

    const result = await acceptInvitation({ token: staff.token, password: PASSWORD });
    expect(result.accepted).toBe(true);
    expect(await User.countDocuments({ email: 'new.staff@example.com', role: 'staff' })).toBe(1);
  });
});