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
import { Category } from '../catalog/category.model.js';
import { seedDefaultCategories } from '../catalog/category.seed.js';
import { Application } from './application.model.js';
import { VendorDocument } from './document.model.js';
import {
  call,
  fake,
  makeUser,
  resetVault,
  sessionFor,
  upload,
  vaultFileCount,
} from './application-test-helpers.js';
import { makeAgent, makeReviewer, review, submittedApplication } from './review-test-helpers.js';
import { EXPECTED, binaryOrJson, documentsByKind } from './document-download-test-helpers.js';

let staff;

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
  await seedDefaultCategories();
  staff = await makeReviewer('staff', ['applications.view']);
});

afterAll(async () => {
  await resetVault();
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const download = (applicationId, documentId, tokens = staff.tokens, options) =>
  review(tokens, 'post', `/applications/${applicationId}/documents/${documentId}/download`, {}, options)
    .buffer(true)
    .parse(binaryOrJson);
const viewAudits = () => AuditLog.find({ action: 'document.viewed' });

describe('a reviewer downloading a document', () => {
  it('gets the exact file as a download with safe headers, and the view is recorded', async () => {
    const { application } = await submittedApplication();
    const document = (await documentsByKind(application._id)).passport_photo;
    const expected = EXPECTED.passport_photo.bytes;

    const res = await download(application._id, document._id);
    expect(res.status).toBe(200);
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(res.body.equals(expected)).toBe(true);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="passport_photo-${document._id}.jpg"`
    );
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBe("sandbox; default-src 'none'");
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['content-length']).toBe(String(expected.length));

    const audits = await viewAudits();
    expect(audits).toHaveLength(1);
    expect(audits[0].actorRole).toBe('staff');
    expect(String(audits[0].actorId)).toBe(String(staff.user._id));
    expect(audits[0].targetType).toBe('document');
    expect(audits[0].targetId).toBe(String(document._id));
    expect(audits[0].details).toEqual({
      kind: 'passport_photo',
      format: 'jpeg',
      size: expected.length,
      applicationId: String(application._id),
    });
    expect(audits[0].ipHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('serves each kind with the right type and extension, under a name that holds nothing the applicant typed', async () => {
    const { application } = await submittedApplication();
    const documents = await documentsByKind(application._id);

    for (const [kind, expected] of Object.entries(EXPECTED)) {
      const res = await download(application._id, documents[kind]._id);
      expect(res.status, kind).toBe(200);
      expect(res.body.equals(expected.bytes), kind).toBe(true);
      expect(res.headers['content-type'], kind).toBe(expected.type);
      expect(res.headers['content-disposition'], kind).toBe(
        `attachment; filename="${kind}-${documents[kind]._id}.${expected.extension}"`
      );
    }
    expect(await viewAudits()).toHaveLength(5);
  });

  it('records every download, however many there are', async () => {
    const { application } = await submittedApplication();
    const document = (await documentsByKind(application._id)).cv;

    for (let n = 0; n < 2; n += 1) {
      expect((await download(application._id, document._id)).status).toBe(200);
    }
    const audits = await viewAudits();
    expect(audits).toHaveLength(2);
    expect(audits.every((entry) => entry.targetId === String(document._id))).toBe(true);
  });

  it('sends nothing when the audit record cannot be written', async () => {
    const { application } = await submittedApplication();
    const document = (await documentsByKind(application._id)).cv;
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await download(application._id, document._id);
    expect(res.status).toBe(500);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.headers['content-disposition']).toBeUndefined();
    expect(Buffer.isBuffer(res.body)).toBe(false);
    expect(JSON.stringify(res.body)).not.toContain('%PDF');
    expect(await viewAudits()).toHaveLength(0);
  });

  it('answers 500 and records nothing when the stored file is missing', async () => {
    const { application } = await submittedApplication();
    const document = (await documentsByKind(application._id)).cv;
    await getDocumentVault().delete(document.storageKey);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await download(application._id, document._id);
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('DOCUMENT_UNAVAILABLE');
    expect(errors).toHaveBeenCalled();
    expect(await viewAudits()).toHaveLength(0);
  });

  it('gives one identical not-found answer for anything that is not a submitted application\'s own document', async () => {
    const first = await submittedApplication();
    const second = await submittedApplication();
    const firstDocs = await documentsByKind(first.application._id);
    const secondDocs = await documentsByKind(second.application._id);

    // An application that was never submitted, with a real document in it.
    const owner = await makeUser('vendor');
    const ownerTokens = await sessionFor(owner);
    await call(ownerTokens, 'post', '/vendor/application', {});
    await upload(ownerTokens, 'cv', fake.pdf(9));
    const draft = await Application.findOne({ vendorId: owner._id });
    const draftDocument = await VendorDocument.findOne({ applicationId: draft._id });

    const unknown = await download(first.application._id, '000000000000000000000000');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');

    const attempts = [
      [first.application._id, secondDocs.cv._id],
      [second.application._id, firstDocs.cv._id],
      [draft._id, draftDocument._id],
      ['000000000000000000000000', firstDocs.cv._id],
      ['not-an-id', firstDocs.cv._id],
      [first.application._id, 'not-an-id'],
    ];
    for (const [applicationId, documentId] of attempts) {
      const res = await download(applicationId, documentId);
      expect(res.status, `${applicationId} ${documentId}`).toBe(404);
      expect(res.body).toEqual(unknown.body);
    }
    expect(await viewAudits()).toHaveLength(0);
  });

  it('needs applications.view, has no admin bypass and refuses everyone else', async () => {
    const { application, tokens: vendorTokens } = await submittedApplication();
    const document = (await documentsByKind(application._id)).cv;

    const lacking = [
      await makeReviewer('staff', []),
      await makeReviewer('staff', ['applications.assign', 'vendors.approve', 'applications.reveal']),
      await makeReviewer('admin', []),
      { tokens: await sessionFor(await makeAgent(), 'agent') },
      { tokens: vendorTokens },
      { tokens: await sessionFor(await makeUser('customer'), 'storefront') },
    ];
    for (const person of lacking) {
      const res = await download(application._id, document._id, person.tokens);
      expect(res.status).toBe(403);
      expect(Buffer.isBuffer(res.body)).toBe(false);
    }

    const garbage = { ...staff.tokens, access: 'garbage', refresh: 'garbage' };
    expect((await download(application._id, document._id, garbage)).status).toBe(401);

    const noToken = await download(application._id, document._id, staff.tokens, { csrf: null });
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe('CSRF_TOKEN_INVALID');
    expect(await viewAudits()).toHaveLength(0);
  });

  it('lets an admin who holds the permission download', async () => {
    const admin = await makeReviewer('admin', ['applications.view']);
    const { application } = await submittedApplication();
    const document = (await documentsByKind(application._id)).business_photo;

    const res = await download(application._id, document._id, admin.tokens);
    expect(res.status).toBe(200);
    expect(res.body.equals(EXPECTED.business_photo.bytes)).toBe(true);
    expect((await viewAudits())[0].actorRole).toBe('admin');
  });

  it('changes nothing about the application, its documents or the vault', async () => {
    const { application } = await submittedApplication();
    const document = (await documentsByKind(application._id)).cac_certificate;
    const before = await Application.findById(application._id).lean();
    const documentCount = await VendorDocument.countDocuments();
    const vaultBefore = await vaultFileCount();

    await download(application._id, document._id);

    const after = await Application.findById(application._id).lean();
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    expect(after.status).toBe(before.status);
    expect(await VendorDocument.countDocuments()).toBe(documentCount);
    expect(await vaultFileCount()).toBe(vaultBefore);
  });

  it('is not available to the applicant for their own documents', async () => {
    const { application, tokens: vendorTokens } = await submittedApplication();
    const document = (await documentsByKind(application._id)).cv;

    const own = await call(vendorTokens, 'post', `/vendor/application/documents/${document._id}/download`, {});
    expect(own.status).toBe(404);

    const viaReview = await download(application._id, document._id, vendorTokens);
    expect(viaReview.status).toBe(403);
    expect(await viewAudits()).toHaveLength(0);
    expect(await VendorDocument.countDocuments({ applicationId: application._id })).toBe(5);
  });

  it('is limited per address', async () => {
    const limited = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, applicationSave: { windowSeconds: 3600, max: 2 } },
    });
    const { application } = await submittedApplication();
    const document = (await documentsByKind(application._id)).cv;
    const go = () => download(application._id, document._id, staff.tokens, { application: limited });

    expect((await go()).status).toBe(200);
    expect((await go()).status).toBe(200);
    const blocked = await go();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(await viewAudits()).toHaveLength(2);
  });
});