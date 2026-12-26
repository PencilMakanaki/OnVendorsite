import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { DEFAULT_RATE_LIMITS } from '../../config/rate-limits.js';
import { createApp } from '../../app.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Category } from '../catalog/category.model.js';
import { seedDefaultCategories } from '../catalog/category.seed.js';
import { Application } from './application.model.js';
import { VendorDocument } from './document.model.js';
import { call, makeUser, resetVault, sessionFor } from './application-test-helpers.js';
import { makeAgent, makeReviewer, submittedApplication } from './review-test-helpers.js';
import { EXPECTED, binaryOrJson, documentsByKind } from './document-download-test-helpers.js';

let agent;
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
  await seedDefaultCategories();
  agent = await makeAgent({ firstName: 'Kemi', lastName: 'Ade' });
  tokens = await sessionFor(agent, 'agent');
});

afterAll(async () => {
  await resetVault();
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const download = (applicationId, documentId, t = tokens, options) =>
  call(t, 'post', `/agent/applications/${applicationId}/documents/${documentId}/download`, {}, options)
    .buffer(true)
    .parse(binaryOrJson);
const viewAudits = () => AuditLog.find({ action: 'document.viewed' });

// A really submitted application, assigned to this agent.
async function assignedCase() {
  const made = await submittedApplication();
  await Application.updateOne(
    { _id: made.application._id },
    { $set: { status: 'assigned', assignedAgentId: agent._id, assignedAt: new Date() } }
  );
  return made;
}

describe('an agent downloading a document', () => {
  it('gets the exact file from their own assigned case, and the view is recorded', async () => {
    const { application } = await assignedCase();
    const document = (await documentsByKind(application._id)).government_id;

    const res = await download(application._id, document._id);
    expect(res.status).toBe(200);
    expect(res.body.equals(EXPECTED.government_id.bytes)).toBe(true);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['content-disposition']).toBe(`attachment; filename="government_id-${document._id}.png"`);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBe("sandbox; default-src 'none'");
    expect(res.headers['cache-control']).toContain('no-store');

    const audits = await viewAudits();
    expect(audits).toHaveLength(1);
    expect(audits[0].actorRole).toBe('agent');
    expect(String(audits[0].actorId)).toBe(String(agent._id));
    expect(audits[0].details).toEqual({
      kind: 'government_id',
      format: 'png',
      size: EXPECTED.government_id.bytes.length,
      applicationId: String(application._id),
    });
  });

  it('works only while the case is assigned, and stops once the report is in, for every other status and after a reassignment', async () => {
    const { application } = await assignedCase();
    const document = (await documentsByKind(application._id)).cv;
    expect((await download(application._id, document._id)).status).toBe(200);

    const stopped = ['report_received', 'awaiting_assignment', 'changes_requested', 'approved', 'rejected', 'withdrawn'];
    for (const status of stopped) {
      await Application.updateOne({ _id: application._id }, { $set: { status } });
      expect((await download(application._id, document._id)).status, status).toBe(404);
    }

    const other = await makeAgent();
    await Application.updateOne(
      { _id: application._id },
      { $set: { status: 'assigned', assignedAgentId: other._id } }
    );
    expect((await download(application._id, document._id)).status).toBe(404);
    expect(await viewAudits()).toHaveLength(1);
  });

  it('gives one identical not-found answer for anything that is not their own case or document', async () => {
    const mine = await assignedCase();
    const mineDocs = await documentsByKind(mine.application._id);

    const other = await makeAgent();
    const theirs = await submittedApplication();
    await Application.updateOne(
      { _id: theirs.application._id },
      { $set: { status: 'assigned', assignedAgentId: other._id, assignedAt: new Date() } }
    );
    const theirDocs = await documentsByKind(theirs.application._id);

    const unknown = await download(mine.application._id, '000000000000000000000000');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');

    const attempts = [
      [mine.application._id, theirDocs.cv._id],
      [theirs.application._id, theirDocs.cv._id],
      ['000000000000000000000000', mineDocs.cv._id],
      ['not-an-id', mineDocs.cv._id],
      [mine.application._id, 'not-an-id'],
    ];
    for (const [applicationId, documentId] of attempts) {
      const res = await download(applicationId, documentId);
      expect(res.status, `${applicationId} ${documentId}`).toBe(404);
      expect(res.body).toEqual(unknown.body);
    }
    expect(await viewAudits()).toHaveLength(0);
  });

  it('is for agents at the agent portal only, with sign-in and the security token', async () => {
    const { application, tokens: vendorTokens } = await assignedCase();
    const document = (await documentsByKind(application._id)).cv;
    const staff = await makeReviewer('staff', ['applications.view', 'applications.assign', 'applications.reveal']);
    const admin = await makeReviewer('admin', ['applications.view', 'applications.assign', 'applications.reveal']);
    const outsiders = [
      staff.tokens,
      admin.tokens,
      vendorTokens,
      await sessionFor(await makeUser('customer'), 'storefront'),
    ];
    for (const outsider of outsiders) {
      const res = await download(application._id, document._id, outsider);
      expect(res.status).toBe(403);
      expect(Buffer.isBuffer(res.body)).toBe(false);
    }

    const garbage = { ...tokens, access: 'garbage', refresh: 'garbage' };
    expect((await download(application._id, document._id, garbage)).status).toBe(401);

    const noToken = await download(application._id, document._id, tokens, { csrf: null });
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe('CSRF_TOKEN_INVALID');
    expect(await viewAudits()).toHaveLength(0);
  });

  it('sends nothing when the audit record cannot be written', async () => {
    const { application } = await assignedCase();
    const document = (await documentsByKind(application._id)).cv;
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await download(application._id, document._id);
    expect(res.status).toBe(500);
    expect(res.headers['content-disposition']).toBeUndefined();
    expect(Buffer.isBuffer(res.body)).toBe(false);
    expect(JSON.stringify(res.body)).not.toContain('%PDF');
    expect(await viewAudits()).toHaveLength(0);
  });

  it('is limited per address', async () => {
    const limited = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, applicationSave: { windowSeconds: 3600, max: 2 } },
    });
    const { application } = await assignedCase();
    const document = (await documentsByKind(application._id)).cv;
    const go = () => download(application._id, document._id, tokens, { application: limited });

    expect((await go()).status).toBe(200);
    expect((await go()).status).toBe(200);
    const blocked = await go();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(await viewAudits()).toHaveLength(2);
  });
});