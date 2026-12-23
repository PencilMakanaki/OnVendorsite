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
import { makeAgent, makeReviewer, quickApplication, submittedApplication } from './review-test-helpers.js';

let agent;
let tokens;

const SECRETS = ['+2348031234567', '99 Secret Road, Ikeja', '+2348099998888', '7 Other Street, Yaba'];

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

const contacts = (id, body = {}, t = tokens, options) =>
  call(t, 'post', `/agent/applications/${id}/guarantor-contacts`, body, options);
const revealAudit = () => AuditLog.find({ action: 'sensitive.revealed' });

// A really submitted application, with encrypted values, assigned to this agent.
async function assignedCase() {
  const { application } = await submittedApplication();
  await Application.updateOne(
    { _id: application._id },
    { $set: { status: 'assigned', assignedAgentId: agent._id, assignedAt: new Date() } }
  );
  return application;
}

describe('the guarantor contact look-up', () => {
  it('gives both guarantors in full for the agent\'s own assigned case, and is not cached', async () => {
    const application = await assignedCase();
    const res = await contacts(application._id);

    expect(res.status).toBe(200);
    expect(res.body.data.guarantors).toEqual({
      first: { name: 'Ada Obi', phone: '+2348031234567', address: '99 Secret Road, Ikeja' },
      second: { name: 'Bola Ade', phone: '+2348099998888', address: '7 Other Street, Yaba' },
    });
    expect(res.headers['cache-control']).toContain('no-store');
  });

  it('answers with nothing but the guarantors, never the ID number or the bank account number', async () => {
    const application = await assignedCase();
    const res = await contacts(application._id);

    expect(Object.keys(res.body.data)).toEqual(['guarantors']);
    for (const slot of ['first', 'second']) {
      expect(Object.keys(res.body.data.guarantors[slot]).sort()).toEqual(['address', 'name', 'phone']);
    }
    const text = JSON.stringify(res.body);
    for (const secret of ['0123456789', 'A01234567', 'First Example Bank']) {
      expect(text, secret).not.toContain(secret);
    }
  });

  it('records every look-up in the audit log, holding no values', async () => {
    const application = await assignedCase();
    await contacts(application._id);
    await contacts(application._id);

    const entries = await revealAudit();
    expect(entries).toHaveLength(2);
    for (const entry of entries) {
      expect(entry.actorRole).toBe('agent');
      expect(String(entry.actorId)).toBe(String(agent._id));
      expect(entry.targetType).toBe('application');
      expect(entry.targetId).toBe(String(application._id));
      expect(entry.details).toEqual({ reason: 'guarantor_contact', provided: 4 });
      expect(entry.ipHash).toMatch(/^[0-9a-f]{64}$/);
      const text = JSON.stringify(entry.toObject());
      for (const secret of SECRETS) expect(text, secret).not.toContain(secret);
    }
  });

  it('shows nothing when the audit record cannot be written', async () => {
    const application = await assignedCase();
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await contacts(application._id);
    expect(res.status).toBe(500);
    const text = JSON.stringify(res.body);
    for (const secret of SECRETS) expect(text, secret).not.toContain(secret);
    expect(await revealAudit()).toHaveLength(0);
  });

  it('gives one identical not-found answer for anything that is not this agent\'s assigned case', async () => {
    const other = await makeAgent();
    const cases = [
      await quickApplication({ status: 'assigned', assignedAgentId: other._id, assignedAt: new Date() }),
      await quickApplication({ status: 'awaiting_assignment', assignedAgentId: agent._id }),
      await quickApplication({ status: 'draft', submittedAt: null, assignedAgentId: agent._id }),
      await quickApplication({ status: 'approved', assignedAgentId: agent._id }),
    ];

    const unknown = await contacts('000000000000000000000000');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');

    for (const application of cases) {
      const res = await contacts(application._id);
      expect(res.status, application.status).toBe(404);
      expect(res.body).toEqual(unknown.body);
    }
    const badId = await contacts('not-an-id');
    expect(badId.status).toBe(404);
    expect(badId.body).toEqual(unknown.body);
    expect(await revealAudit()).toHaveLength(0);
  });

  it('is no longer available once the agent has sent their report', async () => {
    const application = await assignedCase();
    await Application.updateOne({ _id: application._id }, { $set: { status: 'report_received' } });

    const res = await contacts(application._id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_AVAILABLE');
    expect(JSON.stringify(res.body)).not.toContain('+234');
    expect(await revealAudit()).toHaveLength(0);
  });

  it('gives empty values for a case with no guarantor details, and still records the look-up', async () => {
    const application = await quickApplication({
      status: 'assigned',
      assignedAgentId: agent._id,
      assignedAt: new Date(),
    });
    const res = await contacts(application._id);

    expect(res.status).toBe(200);
    expect(res.body.data.guarantors).toEqual({
      first: { name: null, phone: null, address: null },
      second: { name: null, phone: null, address: null },
    });
    const entries = await revealAudit();
    expect(entries).toHaveLength(1);
    expect(entries[0].details).toEqual({ reason: 'guarantor_contact', provided: 0 });
  });

  it('treats one unreadable value as missing and still gives the others', async () => {
    const application = await assignedCase();
    await Application.collection.updateOne(
      { _id: application._id },
      { $set: { 'guarantors.first.phoneEnc': 'f1:AAAA:AAAA:AAAA' } }
    );

    const res = await contacts(application._id);
    expect(res.status).toBe(200);
    expect(res.body.data.guarantors.first).toEqual({
      name: 'Ada Obi',
      phone: null,
      address: '99 Secret Road, Ikeja',
    });
    expect(res.body.data.guarantors.second.phone).toBe('+2348099998888');
    expect((await revealAudit())[0].details.provided).toBe(3);
  });

  it('refuses a request that carries anything in its body', async () => {
    const application = await assignedCase();
    const bodies = [{ reason: 'other' }, { reason: 'guarantor_contact' }, { agentId: String(agent._id) }, []];
    for (const body of bodies) {
      const res = await contacts(application._id, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect(await revealAudit()).toHaveLength(0);
  });

  it('is for agents at the agent portal only, with sign-in and the security token', async () => {
    const application = await assignedCase();
    const staff = await makeReviewer('staff', ['applications.view', 'applications.assign', 'applications.reveal']);
    const admin = await makeReviewer('admin', ['applications.view', 'applications.assign', 'applications.reveal']);
    const outsiders = [
      staff.tokens,
      admin.tokens,
      await sessionFor(await makeUser('vendor')),
      await sessionFor(await makeUser('customer'), 'storefront'),
    ];
    for (const outsider of outsiders) {
      expect((await contacts(application._id, {}, outsider)).status).toBe(403);
    }
    const garbage = { ...tokens, access: 'garbage', refresh: 'garbage' };
    expect((await contacts(application._id, {}, garbage)).status).toBe(401);

    const noToken = await contacts(application._id, {}, tokens, { csrf: null });
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe('CSRF_TOKEN_INVALID');
    expect(await revealAudit()).toHaveLength(0);
  });

  it('changes nothing about the application', async () => {
    const application = await assignedCase();
    const before = await Application.findById(application._id).lean();

    await contacts(application._id);

    const after = await Application.findById(application._id).lean();
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    expect(after.status).toBe('assigned');
    expect(after.reports).toHaveLength(0);
  });

  it('leaves the agent\'s ordinary detail free of these values', async () => {
    const application = await assignedCase();
    await contacts(application._id);

    const detail = await call(tokens, 'get', `/agent/applications/${application._id}`);
    expect(detail.status).toBe(200);
    const text = JSON.stringify(detail.body);
    for (const secret of SECRETS) expect(text, secret).not.toContain(secret);
  });

  it('is limited per address', async () => {
    const limited = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, applicationSave: { windowSeconds: 3600, max: 2 } },
    });
    const application = await assignedCase();
    const send = () => contacts(application._id, {}, tokens, { application: limited });

    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    const blocked = await send();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(await revealAudit()).toHaveLength(2);
  });
});