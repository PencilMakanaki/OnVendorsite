import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { getEmailProvider } from '../../providers/email/index.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Category } from '../catalog/category.model.js';
import { seedDefaultCategories } from '../catalog/category.seed.js';
import { Application } from './application.model.js';
import { VendorDocument } from './document.model.js';
import { APPLICATION_WITHDRAWN_SUBJECT } from './vendor-notifications.js';
import {
  call,
  fake,
  makeUser,
  resetVault,
  sessionFor,
  upload,
  vaultFileCount,
} from './application-test-helpers.js';
import { fillApplication } from './application-fixtures.js';

let vendor;
let tokens;

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  for (const model of [User, Session, Application, VendorDocument, AuditLog, Category, RateLimitCounter]) {
    await model.syncIndexes();
  }
});

beforeEach(async () => {
  vi.restoreAllMocks();
  await User.deleteMany({});
  await Session.deleteMany({});
  await Application.deleteMany({});
  await VendorDocument.deleteMany({});
  await RateLimitCounter.deleteMany({});
  await Category.deleteMany({});
  await AuditLog.collection.deleteMany({});
  await resetVault();
  getEmailProvider().clear();
  await seedDefaultCategories();
  vendor = await makeUser('vendor');
  tokens = await sessionFor(vendor);
  await call(tokens, 'post', '/vendor/application', {});
});

afterAll(async () => {
  await resetVault();
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const withdraw = (t = tokens, options) => call(t, 'post', '/vendor/application/withdraw', {}, options);
const submit = () => call(tokens, 'post', '/vendor/application/submit', {});
const history = (t = tokens) => call(t, 'get', '/vendor/application/history');
const start = () => call(tokens, 'post', '/vendor/application', {});
const emailsTo = (to, subject) =>
  getEmailProvider().sent.filter((message) => message.to === to && message.subject === subject);

describe('withdrawing an application', () => {
  it('withdraws a draft, records it and sends a confirmation', async () => {
    const res = await withdraw();
    expect(res.status).toBe(200);
    expect(res.body.data.application).toMatchObject({ status: 'withdrawn', canEdit: false });

    const stored = await Application.findOne({ vendorId: vendor._id });
    expect(stored.status).toBe('withdrawn');
    expect(stored.live).toBe(false);
    expect(stored.withdrawnAt).toBeInstanceOf(Date);
    expect(stored.toObject().history[0]).toMatchObject({ from: 'draft', to: 'withdrawn', byRole: 'vendor' });

    const audit = await AuditLog.find({ action: 'application.withdrawn' });
    expect(audit).toHaveLength(1);
    expect(audit[0].details).toEqual({ from: 'draft' });
    expect(emailsTo(vendor.email, APPLICATION_WITHDRAWN_SUBJECT)).toHaveLength(1);
  });

  it('withdraws from awaiting assignment and from changes requested', async () => {
    for (const status of ['awaiting_assignment', 'changes_requested']) {
      await Application.updateOne({ vendorId: vendor._id, live: true }, { $set: { status } });
      const res = await withdraw();
      expect(res.status, status).toBe(200);
      expect(res.body.data.application.status).toBe('withdrawn');
      expect((await start()).status).toBe(201);
    }
    expect(await Application.countDocuments({ vendorId: vendor._id, status: 'withdrawn' })).toBe(2);
  });

  it('refuses once an agent has been assigned, and changes nothing', async () => {
    for (const status of ['assigned', 'report_received', 'approved']) {
      await Application.updateOne({ vendorId: vendor._id }, { $set: { status } });
      const res = await withdraw();
      expect(res.status, status).toBe(409);
      expect(res.body.error.code).toBe('CANNOT_WITHDRAW');

      const stored = await Application.findOne({ vendorId: vendor._id });
      expect(stored.status).toBe(status);
      expect(stored.live).toBe(true);
    }
    expect(await AuditLog.countDocuments({ action: 'application.withdrawn' })).toBe(0);
    expect(emailsTo(vendor.email, APPLICATION_WITHDRAWN_SUBJECT)).toHaveLength(0);
  });

  it('says there is nothing to withdraw when there is no live application', async () => {
    expect((await withdraw()).status).toBe(200);
    const again = await withdraw();
    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe('NO_APPLICATION');

    const lonely = await sessionFor(await makeUser('vendor'));
    expect((await withdraw(lonely)).status).toBe(404);
  });

  it('keeps the documents and their encrypted files', async () => {
    await upload(tokens, 'cv', fake.pdf(1));
    await upload(tokens, 'business_photo', fake.jpeg(2));
    await withdraw();

    expect(await VendorDocument.countDocuments()).toBe(2);
    expect(await vaultFileCount()).toBe(2);
  });

  it('lets the vendor start again, linked to the withdrawn application', async () => {
    await withdraw();
    const again = await start();
    expect(again.status).toBe(201);
    expect(again.body.data.application.startedAfterEarlierApplication).toBe(true);
    expect(await Application.countDocuments({ vendorId: vendor._id })).toBe(2);
  });

  it('leaves the application alone when the audit record cannot be written', async () => {
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await withdraw();
    expect(res.status).toBe(500);

    const stored = await Application.findOne({ vendorId: vendor._id });
    expect(stored.status).toBe('draft');
    expect(stored.live).toBe(true);
    expect(stored.toObject().history).toHaveLength(0);
    expect(emailsTo(vendor.email, APPLICATION_WITHDRAWN_SUBJECT)).toHaveLength(0);
  });

  it('needs sign-in, the vendor role and the security token', async () => {
    expect((await withdraw({ ...tokens, access: 'garbage', refresh: 'garbage' })).status).toBe(401);
    const customer = await sessionFor(await makeUser('customer'), 'storefront');
    expect((await withdraw(customer)).status).toBe(403);

    const noToken = await withdraw(tokens, { csrf: null });
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe('CSRF_TOKEN_INVALID');
    expect((await Application.findOne({ vendorId: vendor._id })).status).toBe('draft');
  });
});

describe('the status history', () => {
  it('is empty before anything has changed', async () => {
    const res = await history();
    expect(res.status).toBe(200);
    expect(res.body.data.history).toEqual([]);
  });

  it('shows each change in order, with only from, to and when', async () => {
    await fillApplication(tokens);
    await submit();
    await withdraw();

    const entries = (await history()).body.data.history;
    expect(entries.map((entry) => `${entry.from}>${entry.to}`)).toEqual([
      'draft>awaiting_assignment',
      'awaiting_assignment>withdrawn',
    ]);
    for (const entry of entries) expect(Object.keys(entry).sort()).toEqual(['at', 'from', 'to']);
    expect(new Date(entries[0].at).getTime()).toBeLessThanOrEqual(new Date(entries[1].at).getTime());
  });

  it('shows only the signed-in vendor\'s own history, and needs a vendor with an application', async () => {
    await fillApplication(tokens);
    await submit();

    const other = await sessionFor(await makeUser('vendor'));
    await call(other, 'post', '/vendor/application', {});
    expect((await history(other)).body.data.history).toEqual([]);

    const lonely = await sessionFor(await makeUser('vendor'));
    const none = await history(lonely);
    expect(none.status).toBe(404);
    expect(none.body.error.code).toBe('NO_APPLICATION');

    expect((await history({ ...tokens, access: 'garbage', refresh: 'garbage' })).status).toBe(401);
    const customer = await sessionFor(await makeUser('customer'), 'storefront');
    expect((await history(customer)).status).toBe(403);
  });
});