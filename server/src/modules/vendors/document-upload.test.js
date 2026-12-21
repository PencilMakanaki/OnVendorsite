import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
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
import { MAX_FILE_BYTES } from './document.constants.js';
import { uploadDocument } from './document.service.js';
import { VAULT_DIR, call, fake, makeUser, resetVault, sessionFor, upload, vaultFileCount } from './application-test-helpers.js';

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

const send = (kind, buffer, options) => upload(tokens, kind, buffer, options);

describe('uploading a document', () => {
  it('stores a valid file, shows it without any internals and records who uploaded it', async () => {
    const bytes = fake.jpeg(1);
    const res = await send('passport_photo', bytes);

    expect(res.status).toBe(201);
    expect(res.body.data.document).toMatchObject({
      kind: 'passport_photo',
      label: 'Passport photograph',
      format: 'jpeg',
      contentType: 'image/jpeg',
      size: bytes.length,
    });
    expect(Object.keys(res.body.data.document).sort()).toEqual(
      ['contentType', 'format', 'id', 'kind', 'label', 'size', 'uploadedAt']
    );
    expect(JSON.stringify(res.body)).not.toMatch(/storageKey|contentHash|"slot"/);
    expect(await vaultFileCount()).toBe(1);

    const audit = await AuditLog.find({ action: 'document.uploaded' });
    expect(audit).toHaveLength(1);
    expect(audit[0].targetId).toBe(res.body.data.document.id);
    expect(audit[0].actorRole).toBe('vendor');
    expect(audit[0].details).toEqual({ kind: 'passport_photo', format: 'jpeg', size: bytes.length });
  });

  it('keeps the file encrypted in the vault and gives back exactly the same bytes', async () => {
    const bytes = fake.pdf(3);
    await send('cv', bytes);
    const stored = await VendorDocument.findOne({ kind: 'cv' });

    expect((await getDocumentVault().get(stored.storageKey)).equals(bytes)).toBe(true);
    const onDisk = await readFile(join(VAULT_DIR, stored.storageKey.slice(0, 2), `${stored.storageKey}.bin`));
    expect(onDisk.includes(Buffer.from('%PDF-1.7'))).toBe(false);
    expect(stored.contentHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('refuses files that are not what the kind needs, whatever they claim', async () => {
    const html = Buffer.from(`<html><script>alert(1)</script>${'x'.repeat(200)}</html>`);
    const notRecognised = await send('passport_photo', html);
    expect(notRecognised.status).toBe(400);
    expect(notRecognised.body.error.code).toBe('INVALID_FILE');

    const wrong = [
      ['passport_photo', fake.pdf()],
      ['cv', fake.jpeg()],
      ['cv', fake.png()],
      ['business_photo', fake.pdf()],
    ];
    for (const [kind, bytes] of wrong) {
      const res = await send(kind, bytes);
      expect(res.status, kind).toBe(400);
      expect(res.body.error.code).toBe('FORMAT_NOT_ALLOWED');
    }
    expect((await send('cv', fake.jpeg())).body.error.message).toBe('CV must be a PDF file.');

    expect(await VendorDocument.countDocuments()).toBe(0);
    expect(await vaultFileCount()).toBe(0);
  });

  it('refuses a file that is too small, empty or missing', async () => {
    const tiny = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(10)]);
    for (const body of [tiny, Buffer.alloc(0), undefined]) {
      const res = await send('passport_photo', body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_FILE');
    }
    expect(await vaultFileCount()).toBe(0);
  });

  it('wants the file itself as octet-stream and refuses any other content type', async () => {
    for (const contentType of ['image/jpeg', 'text/plain', 'multipart/form-data; boundary=x']) {
      const res = await send('passport_photo', fake.jpeg(), { contentType });
      expect(res.status, contentType).toBe(415);
      expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    }
    expect(await vaultFileCount()).toBe(0);
  });

  it('refuses a file over 8 MB', async () => {
    const res = await send('passport_photo', Buffer.alloc(MAX_FILE_BYTES + 1, 1));
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(await vaultFileCount()).toBe(0);
    expect(await VendorDocument.countDocuments()).toBe(0);
  });

  it('replaces a single-file document, deleting the old encrypted file', async () => {
    await send('cv', fake.pdf(1));
    const first = await VendorDocument.findOne({ kind: 'cv' });
    const second = await send('cv', fake.pdf(2));

    expect(second.status).toBe(201);
    const documents = await VendorDocument.find({ kind: 'cv' });
    expect(documents).toHaveLength(1);
    expect(String(documents[0]._id)).toBe(second.body.data.document.id);
    expect(await vaultFileCount()).toBe(1);
    await expect(getDocumentVault().get(first.storageKey)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await getDocumentVault().get(documents[0].storageKey)).equals(fake.pdf(2))).toBe(true);

    const deleted = await AuditLog.find({ action: 'document.deleted' });
    expect(deleted).toHaveLength(1);
    expect(deleted[0].details.reason).toBe('replaced');
    expect(deleted[0].targetId).toBe(String(first._id));
  });

  it('fills numbered slots for multi-file kinds, up to the limit', async () => {
    for (let n = 1; n <= 5; n += 1) {
      expect((await send('business_photo', fake.jpeg(n))).status).toBe(201);
    }
    const sixth = await send('business_photo', fake.jpeg(6));
    expect(sixth.status).toBe(409);
    expect(sixth.body.error.code).toBe('TOO_MANY_FILES');

    await send('government_id', fake.png(1));
    await send('government_id', fake.pdf(2));
    expect((await send('government_id', fake.jpeg(3))).body.error.code).toBe('TOO_MANY_FILES');

    const slots = (await VendorDocument.find({ kind: 'business_photo' })).map((d) => d.slot).sort();
    expect(slots).toEqual([1, 2, 3, 4, 5].map((n) => `business_photo:${n}`));
    expect(await VendorDocument.countDocuments()).toBe(7);
    expect(await vaultFileCount()).toBe(7);
  });

  it('accepts the formats each kind allows', async () => {
    const allowed = [
      ['passport_photo', fake.png()],
      ['government_id', fake.pdf()],
      ['cac_certificate', fake.jpeg()],
      ['business_photo', fake.png()],
    ];
    for (const [kind, bytes] of allowed) expect((await send(kind, bytes)).status, kind).toBe(201);
  });

  it('stores nothing when the audit record cannot be written', async () => {
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await send('cv', fake.pdf());
    expect(res.status).toBe(500);
    expect(await VendorDocument.countDocuments()).toBe(0);
    expect(await vaultFileCount()).toBe(0);
  });

  it('stores nothing when the vault cannot take the file', async () => {
    vi.spyOn(getDocumentVault(), 'put').mockRejectedValueOnce(new Error('disk full'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await send('cv', fake.pdf());
    expect(res.status).toBe(500);
    expect(await VendorDocument.countDocuments()).toBe(0);
    expect(await AuditLog.countDocuments({ action: 'document.uploaded' })).toBe(0);
  });

  it('still succeeds when an old file cannot be deleted, and logs the leftover', async () => {
    await send('cv', fake.pdf(1));
    vi.spyOn(getDocumentVault(), 'delete').mockRejectedValueOnce(new Error('locked'));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await send('cv', fake.pdf(2));
    expect(res.status).toBe(201);
    expect(await VendorDocument.countDocuments({ kind: 'cv' })).toBe(1);
    expect(await vaultFileCount()).toBe(2);
    expect(errors).toHaveBeenCalled();
  });

  it('allows uploads only while the application is draft or changes requested', async () => {
    for (const status of ['awaiting_assignment', 'assigned', 'report_received', 'approved']) {
      await Application.updateOne({ vendorId: vendor._id }, { $set: { status } });
      const res = await send('cv', fake.pdf());
      expect(res.status, status).toBe(409);
      expect(res.body.error.code).toBe('NOT_EDITABLE');
    }
    expect(await vaultFileCount()).toBe(0);

    await Application.updateOne({ vendorId: vendor._id }, { $set: { status: 'changes_requested' } });
    expect((await send('cv', fake.pdf())).status).toBe(201);
  });

  it('checks again inside the transaction, so a late status change still wins', async () => {
    const stale = await Application.findOne({ vendorId: vendor._id }).select('_id vendorId status');
    await Application.updateOne({ _id: stale._id }, { $set: { status: 'awaiting_assignment' } });

    const result = await uploadDocument({
      vendor,
      application: stale,
      kind: 'cv',
      buffer: fake.pdf(),
      ip: '203.0.113.9',
    });
    expect(result.status).toBe('not_editable');
    expect(await VendorDocument.countDocuments()).toBe(0);
    expect(await vaultFileCount()).toBe(0);
  });

  it('is for signed-in vendors with an application, at the vendor portal only', async () => {
    const lonely = await sessionFor(await makeUser('vendor'));
    const noApplication = await upload(lonely, 'cv', fake.pdf());
    expect(noApplication.status).toBe(404);
    expect(noApplication.body.error.code).toBe('NO_APPLICATION');

    expect((await send('cv', fake.pdf(), {})).status).toBe(201);
    const bad = { ...tokens, access: 'garbage', refresh: 'garbage' };
    expect((await upload(bad, 'cv', fake.pdf(2))).status).toBe(401);

    const customer = await sessionFor(await makeUser('customer'), 'storefront');
    expect((await upload(customer, 'cv', fake.pdf(3))).status).toBe(403);
    expect((await upload(await sessionFor(vendor, 'storefront'), 'cv', fake.pdf(4))).status).toBe(401);
    expect(await vaultFileCount()).toBe(1);
  });

  it('needs the security token and a known kind of document', async () => {
    const noToken = await send('cv', fake.pdf(), { csrf: null });
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe('CSRF_TOKEN_INVALID');

    for (const kind of ['selfie', '__proto__', 'cv:1']) {
      const res = await send(kind, fake.pdf());
      expect(res.status, kind).toBe(404);
      expect(res.body.error.code).toBe('UNKNOWN_KIND');
    }
    expect(await vaultFileCount()).toBe(0);
  });

  it('limits uploads per address', async () => {
    const limited = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, documentUpload: { windowSeconds: 3600, max: 2 } },
    });
    const go = (n) => upload(tokens, 'business_photo', fake.jpeg(n), { application: limited });

    expect((await go(1)).status).toBe(201);
    expect((await go(2)).status).toBe(201);
    const blocked = await go(3);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(await VendorDocument.countDocuments()).toBe(2);
  });
});