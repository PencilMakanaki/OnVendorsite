import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Application } from './application.model.js';
import { makeUser, sessionFor, call } from './application-test-helpers.js';

let vendor;
let tokens;

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await User.syncIndexes();
  await Session.syncIndexes();
  await Application.syncIndexes();
  await AuditLog.syncIndexes();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  await User.deleteMany({});
  await Session.deleteMany({});
  await Application.deleteMany({});
  await AuditLog.collection.deleteMany({});
  vendor = await makeUser('vendor');
  tokens = await sessionFor(vendor);
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const start = (t = tokens) => call(t, 'post', '/vendor/application', {});

describe('starting an application', () => {
  it('creates a draft, shows it back, and records who started it', async () => {
    const res = await start();
    expect(res.status).toBe(201);
    expect(res.body.data.application).toMatchObject({
      status: 'draft',
      canEdit: true,
      startedAfterEarlierApplication: false,
    });

    const stored = await Application.find({ vendorId: vendor._id });
    expect(stored).toHaveLength(1);
    expect(stored[0].live).toBe(true);

    const audit = await AuditLog.find({ targetType: 'application' });
    expect(audit).toHaveLength(1);
    expect(audit[0].action).toBe('application.created');
    expect(audit[0].actorRole).toBe('vendor');
    expect(String(audit[0].actorId)).toBe(String(vendor._id));
    expect(audit[0].targetId).toBe(String(stored[0]._id));
    expect(audit[0].ipHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses a second application while one is live', async () => {
    await start();
    const second = await start();
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('APPLICATION_EXISTS');
    expect(await Application.countDocuments({ vendorId: vendor._id })).toBe(1);
    expect(await AuditLog.countDocuments()).toBe(1);
  });

  it('lets only one of two simultaneous requests create it', async () => {
    const results = await Promise.all([start(), start()]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(await Application.countDocuments({ vendorId: vendor._id })).toBe(1);
    expect(await AuditLog.countDocuments()).toBe(1);
  });

  it('creates nothing when the audit record cannot be written', async () => {
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await start();
    expect(res.status).toBe(500);
    expect(await Application.countDocuments()).toBe(0);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('is for signed-in vendors at the vendor portal only', async () => {
    const none = await call({ ...tokens, access: 'garbage', refresh: 'garbage' }, 'post', '/vendor/application', {});
    expect(none.status).toBe(401);

    const customer = await makeUser('customer');
    const asCustomer = await start(await sessionFor(customer, 'storefront'));
    expect(asCustomer.status).toBe(403);
    expect(asCustomer.body.error.code).toBe('FORBIDDEN');

    const wrongPortal = await start(await sessionFor(vendor, 'storefront'));
    expect(wrongPortal.status).toBe(401);

    expect(await Application.countDocuments()).toBe(0);
  });

  it('needs the security token', async () => {
    const res = await call(tokens, 'post', '/vendor/application', {}, { csrf: null });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_TOKEN_INVALID');
    expect(await Application.countDocuments()).toBe(0);
  });

  it('shows nothing before starting, and the draft after', async () => {
    const before = await call(tokens, 'get', '/vendor/application');
    expect(before.status).toBe(200);
    expect(before.body.data.application).toBeNull();

    await start();
    const after = await call(tokens, 'get', '/vendor/application');
    expect(after.body.data.application.status).toBe('draft');

    const unauthenticated = await call({ ...tokens, access: 'garbage', refresh: 'garbage' }, 'get', '/vendor/application');
    expect(unauthenticated.status).toBe(401);
  });

  it('shows each vendor only their own application', async () => {
    const other = await makeUser('vendor');
    const otherTokens = await sessionFor(other);
    await start();
    await start(otherTokens);
    await Application.updateOne({ vendorId: vendor._id }, { $set: { 'bank.accountName': 'Mine Only' } });

    const mine = await call(tokens, 'get', '/vendor/application');
    const theirs = await call(otherTokens, 'get', '/vendor/application');
    expect(mine.body.data.application.bank.accountName).toBe('Mine Only');
    expect(theirs.body.data.application.bank.accountName).toBeNull();
    expect(JSON.stringify(theirs.body)).not.toContain('Mine Only');
  });

  it('lets a vendor start again after a rejection or a withdrawal, linked to the earlier one', async () => {
    await start();
    const first = await Application.findOne({ vendorId: vendor._id });
    await Application.updateOne({ _id: first._id }, { $set: { status: 'rejected', live: false } });

    const again = await start();
    expect(again.status).toBe(201);
    expect(again.body.data.application.startedAfterEarlierApplication).toBe(true);

    const second = await Application.findOne({ vendorId: vendor._id, live: true });
    expect(String(second.previousApplicationId)).toBe(String(first._id));

    await Application.updateOne({ _id: second._id }, { $set: { status: 'withdrawn', live: false } });
    expect((await start()).status).toBe(201);
    expect(await Application.countDocuments({ vendorId: vendor._id })).toBe(3);
    expect(await AuditLog.countDocuments()).toBe(3);
  });

  it('does not allow a new application once one is approved', async () => {
    await start();
    await Application.updateOne({ vendorId: vendor._id }, { $set: { status: 'approved' } });

    const res = await start();
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_APPROVED');
    expect(await Application.countDocuments({ vendorId: vendor._id })).toBe(1);
  });
});