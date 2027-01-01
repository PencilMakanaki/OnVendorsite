import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { getEmailProvider } from '../../providers/email/index.js';
import { User } from '../users/user.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Application } from '../vendors/application.model.js';
import { Store } from '../stores/store.model.js';
import { makeUser } from '../vendors/application-test-helpers.js';
import { makeAgent, quickApplication } from '../vendors/review-test-helpers.js';
import {
  TEST_AGENT_EMAIL,
  TEST_REVIEWER_EMAIL,
  approveTestVendor,
  isLocalDatabase,
  refusalReason,
} from './approve-test-vendor.service.js';

const EMAIL = 'vendor-test1@example.com';
const LOCAL = 'mongodb://127.0.0.1:27018/onvendorsite?replicaSet=rs0';
const MODELS = [User, Application, AuditLog, Store];

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  for (const model of MODELS) await model.syncIndexes();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  for (const model of MODELS) await model.collection.deleteMany({});
  getEmailProvider().clear();
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const run = (overrides = {}) =>
  approveTestVendor({
    email: EMAIL,
    nodeEnv: 'development',
    mongodbUri: LOCAL,
    confirm: async () => true,
    ...overrides,
  });
const testVendor = () => makeUser('vendor', { email: EMAIL });
const auditActions = async () => (await AuditLog.find().sort({ _id: 1 })).map((entry) => entry.action);

describe('where the command may run', () => {
  it('recognises only databases on this computer', () => {
    for (const uri of [LOCAL, 'mongodb://localhost/x', 'mongodb://u:p@[::1]:27018/x', 'mongodb://localhost:1,127.0.0.1:2/x']) {
      expect(isLocalDatabase(uri), uri).toBe(true);
    }
    for (const uri of [
      'mongodb+srv://cluster.example.com/x',
      'mongodb://db.example.com:27017/x',
      'mongodb://localhost:1,db.example.com:2/x',
      'mongodb://localhost.example.com/x',
      'mongodb://localhost@db.example.com/x',
      '',
      undefined,
    ]) {
      expect(isLocalDatabase(uri), uri).toBe(false);
    }
  });

  it('refuses a wrong or missing setting, another database, and other accounts', async () => {
    const good = { nodeEnv: 'development', mongodbUri: LOCAL, email: EMAIL };
    expect(refusalReason(good)).toBeNull();

    const confirm = vi.fn(async () => true);
    for (const wrong of [
      { nodeEnv: 'production' },
      { nodeEnv: 'test' },
      { nodeEnv: undefined },
      { mongodbUri: 'mongodb://db.example.com/x' },
      { email: 'real@example.com' },
      { email: 'my-vendor-test@example.com' },
    ]) {
      const result = await run({ ...wrong, confirm });
      expect(result.status, JSON.stringify(wrong)).toBe('refused');
      expect(result.reason).toBeTruthy();
    }
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe('approving a test application', () => {
  it('goes through the real steps, creates the store, and leaves accounts nobody can use', async () => {
    const vendor = await testVendor();
    const application = await quickApplication({ vendor });

    const result = await run();
    expect(result.status).toBe('ok');
    expect(result.store).toMatchObject({ slug: 'quick-stores', status: 'active' });

    const found = (await Application.findById(application._id)).toObject();
    expect(found.status).toBe('approved');
    expect(found.history.map((entry) => entry.to)).toEqual(['assigned', 'report_received', 'approved']);
    expect(Object.values(found.reports[0].checklist)).toEqual([false, false, false, false]);
    expect(await auditActions()).toEqual([
      'application.assigned',
      'application.report_submitted',
      'application.approved',
      'store.created',
    ]);

    const helpers = await User.find({ email: { $in: [TEST_AGENT_EMAIL, TEST_REVIEWER_EMAIL] } });
    expect(helpers).toHaveLength(2);
    for (const helper of helpers) {
      expect(helper.status).toBe('deactivated');
      expect(helper.permissions).toHaveLength(0);
    }

    expect((await run()).status).toBe('already_approved');
    expect(await Store.countDocuments()).toBe(1);
  });

  it('carries on from a case that was already assigned or reported, and uses the same accounts again', async () => {
    const agent = await makeAgent();
    await quickApplication({ vendor: await testVendor(), status: 'assigned', assignedAgentId: agent._id });
    expect((await run()).status).toBe('ok');

    const second = 'vendor-test2@example.com';
    await quickApplication({
      vendor: await makeUser('vendor', { email: second }),
      status: 'report_received',
    });
    expect((await run({ email: second })).status).toBe('ok');
    expect(await User.countDocuments({ email: /@onvendorsite\.invalid$/ })).toBe(2);
  });

  it('changes nothing without a yes, or when there is nothing waiting', async () => {
    expect((await run()).status).toBe('no_vendor');

    const vendor = await testVendor();
    expect((await run()).status).toBe('not_sent');
    for (const status of ['draft', 'changes_requested', 'withdrawn', 'rejected']) {
      await Application.collection.deleteMany({});
      await quickApplication({ vendor, status });
      expect((await run()).status, status).toBe('not_sent');
    }

    await Application.collection.deleteMany({});
    await quickApplication({ vendor });
    const confirm = vi.fn(async () => false);
    expect((await run({ confirm })).status).toBe('cancelled');
    expect(confirm).toHaveBeenCalledWith({ email: EMAIL, businessName: 'Quick Stores' });
    expect((await Application.findOne()).status).toBe('awaiting_assignment');
    expect(await auditActions()).toEqual([]);
    expect(await User.countDocuments()).toBe(1);
  });
});
