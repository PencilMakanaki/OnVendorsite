import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { DEFAULT_RATE_LIMITS } from '../../config/rate-limits.js';
import { createApp } from '../../app.js';
import { getDocumentVault } from '../../providers/storage/index.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Application } from './application.model.js';
import { VendorDocument } from './document.model.js';
import { call, fake, makeUser, resetVault, sessionFor, upload, vaultFileCount } from './application-test-helpers.js';

let vendor;
let tokens;

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  for (const model of [User, Session, Application, VendorDocument, AuditLog, RateLimitCounter]) {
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
  await AuditLog.collection.deleteMany({});
  await resetVault();
  vendor = await makeUser('vendor');
  tokens = await sessionFor(vendor);
  await call(tokens, 'post', '/vendor/application', {});
});

afterAll(async () => {
  await resetVault();
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const list = (t = tokens) => call(t, 'get', '/vendor/application/documents');
const remove = (id, t = tokens, options) => call(t, 'post', `/vendor/application/documents/${id}/remove`, {}, options);

describe('listing documents', () => {
  it('shows what is required, with nothing uploaded yet', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.data.documents).toEqual([]);
    expect(res.body.data.requirements.map((item) => item.kind)).toEqual([
      'passport_photo',
      'cv',
      'government_id',
      'cac_certificate',
      'business_photo',
    ]);
    expect(res.body.data.requirements.find((item) => item.kind === 'cv')).toEqual({
      kind: 'cv',
      label: 'CV',
      formats: ['pdf'],
      max: 1,
      required: 1,
      uploaded: 0,
    });
  });

  it('lists documents in order of kind, with counts and no internals', async () => {
    await upload(tokens, 'business_photo', fake.jpeg(1));
    await upload(tokens, 'cv', fake.pdf(1));
    await upload(tokens, 'business_photo', fake.png(2));
    await upload(tokens, 'passport_photo', fake.jpeg(3));

    const res = await list();
    expect(res.body.data.documents.map((item) => item.kind)).toEqual([
      'passport_photo',
      'cv',
      'business_photo',
      'business_photo',
    ]);
    expect(res.body.data.requirements.find((item) => item.kind === 'business_photo').uploaded).toBe(2);
    expect(JSON.stringify(res.body)).not.toMatch(/storageKey|contentHash|"slot"/);
  });

  it('shows each vendor only their own documents', async () => {
    const other = await sessionFor(await makeUser('vendor'));
    await call(other, 'post', '/vendor/application', {});
    await upload(tokens, 'cv', fake.pdf(1));
    await upload(other, 'passport_photo', fake.jpeg(1));

    expect((await list()).body.data.documents.map((item) => item.kind)).toEqual(['cv']);
    expect((await list(other)).body.data.documents.map((item) => item.kind)).toEqual(['passport_photo']);
  });

  it('is for signed-in vendors only', async () => {
    expect((await list({ ...tokens, access: 'garbage', refresh: 'garbage' })).status).toBe(401);
    const customer = await sessionFor(await makeUser('customer'), 'storefront');
    expect((await list(customer)).status).toBe(403);
  });

  it('shows the latest application\'s documents, so a new draft starts empty', async () => {
    await upload(tokens, 'cv', fake.pdf(1));
    const first = await Application.findOne({ vendorId: vendor._id });
    await Application.updateOne({ _id: first._id }, { $set: { status: 'rejected', live: false } });
    expect((await list()).body.data.documents).toHaveLength(1);

    await call(tokens, 'post', '/vendor/application', {});
    expect((await list()).body.data.documents).toEqual([]);
  });
});

describe('removing a document', () => {
  it('removes the record and the encrypted file, and records who did it', async () => {
    const uploaded = await upload(tokens, 'business_photo', fake.jpeg(1));
    const id = uploaded.body.data.document.id;
    const stored = await VendorDocument.findById(id);

    const res = await remove(id);
    expect(res.status).toBe(200);
    expect(res.body.data.documents).toEqual([]);
    expect(await VendorDocument.countDocuments()).toBe(0);
    expect(await vaultFileCount()).toBe(0);
    await expect(getDocumentVault().get(stored.storageKey)).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const audit = await AuditLog.find({ action: 'document.deleted' });
    expect(audit).toHaveLength(1);
    expect(audit[0].details).toEqual({ kind: 'business_photo', reason: 'removed' });
    expect(audit[0].targetId).toBe(id);
  });

  it('lets the next upload reuse the freed slot', async () => {
    const ids = [];
    for (let n = 1; n <= 3; n += 1) {
      ids.push((await upload(tokens, 'business_photo', fake.jpeg(n))).body.data.document.id);
    }
    await remove(ids[1]);
    await upload(tokens, 'business_photo', fake.jpeg(9));

    const slots = (await VendorDocument.find()).map((item) => item.slot).sort();
    expect(slots).toEqual(['business_photo:1', 'business_photo:2', 'business_photo:3']);
  });

  it('never removes another vendor\'s document, and treats a bad id as not found', async () => {
    const other = await sessionFor(await makeUser('vendor'));
    await call(other, 'post', '/vendor/application', {});
    const theirs = (await upload(other, 'cv', fake.pdf(1))).body.data.document.id;

    for (const id of [theirs, 'not-an-id', '000000000000000000000000', '../../etc']) {
      const res = await remove(id);
      expect(res.status, id).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
    expect(await VendorDocument.countDocuments()).toBe(1);
    expect(await vaultFileCount()).toBe(1);
  });

  it('is refused when the application cannot be edited, without sign-in or without the token', async () => {
    const id = (await upload(tokens, 'cv', fake.pdf(1))).body.data.document.id;

    expect((await remove(id, tokens, { csrf: null })).body.error.code).toBe('CSRF_TOKEN_INVALID');
    expect((await remove(id, { ...tokens, access: 'garbage', refresh: 'garbage' })).status).toBe(401);

    await Application.updateOne({ vendorId: vendor._id }, { $set: { status: 'awaiting_assignment' } });
    const res = await remove(id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_EDITABLE');
    expect(await VendorDocument.countDocuments()).toBe(1);
  });

  it('still succeeds when the file cannot be deleted from the vault, and logs the leftover', async () => {
    const id = (await upload(tokens, 'cv', fake.pdf(1))).body.data.document.id;
    vi.spyOn(getDocumentVault(), 'delete').mockRejectedValueOnce(new Error('locked'));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await remove(id);
    expect(res.status).toBe(200);
    expect(await VendorDocument.countDocuments()).toBe(0);
    expect(await vaultFileCount()).toBe(1);
    expect(errors).toHaveBeenCalled();
  });
});

describe('saving sections', () => {
  it('is limited per address', async () => {
    const limited = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, applicationSave: { windowSeconds: 3600, max: 2 } },
    });
    const save = () => call(tokens, 'post', '/vendor/application/bank', { bankName: 'Test Bank' }, { application: limited });

    expect((await save()).status).toBe(200);
    expect((await save()).status).toBe(200);
    const blocked = await save();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});