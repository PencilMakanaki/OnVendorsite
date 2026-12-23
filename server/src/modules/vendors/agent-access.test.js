import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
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

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  for (const model of [User, Session, Application, VendorDocument, AuditLog, Category, RateLimitCounter]) {
    await model.syncIndexes();
  }
});

beforeEach(async () => {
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

const get = (path, t = tokens) => call(t, 'get', `/agent${path}`);
const list = (query = '') => get(`/applications${query}`);
const ids = (res) => res.body.data.applications.map((item) => item.id);
const assignTo = (application, who = agent) =>
  Application.updateOne(
    { _id: application._id },
    { $set: { status: 'assigned', assignedAgentId: who._id, assignedAt: new Date() } }
  );
const business = (name) => ({ businessName: name, businessAddress: { city: 'Ikeja', state: 'Lagos' } });

describe('the agent\'s list', () => {
  it('shows only the cases assigned to this agent, oldest assignment first, with a few plain details', async () => {
    const other = await makeAgent();
    const now = Date.now();
    const newer = await quickApplication({
      status: 'assigned',
      assignedAgentId: agent._id,
      assignedAt: new Date(now - 1000),
      business: business('Newer'),
    });
    const older = await quickApplication({
      status: 'assigned',
      assignedAgentId: agent._id,
      assignedAt: new Date(now - 3000),
      business: business('Older'),
    });
    await quickApplication({
      status: 'assigned',
      assignedAgentId: other._id,
      assignedAt: new Date(now - 2000),
      business: business('Not mine'),
    });

    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ page: 1, pageSize: 20, total: 2 });
    expect(ids(res)).toEqual([String(older._id), String(newer._id)]);

    const first = res.body.data.applications[0];
    expect(Object.keys(first).sort()).toEqual([
      'applicantName',
      'assignedAt',
      'businessCity',
      'businessName',
      'businessState',
      'id',
      'status',
    ]);
    expect(first).toMatchObject({
      status: 'assigned',
      applicantName: 'Vee Ndu',
      businessName: 'Older',
      businessCity: 'Ikeja',
      businessState: 'Lagos',
    });

    const theirs = await get('/applications', await sessionFor(other, 'agent'));
    expect(theirs.body.data.total).toBe(1);
  });

  it('shows only cases that are assigned or have a report in, even when an old assignment remains', async () => {
    for (const status of ['assigned', 'report_received']) {
      await quickApplication({ status, assignedAgentId: agent._id, assignedAt: new Date() });
    }
    for (const status of ['awaiting_assignment', 'changes_requested', 'approved', 'rejected', 'withdrawn']) {
      await quickApplication({ status, assignedAgentId: agent._id });
    }

    const res = await list();
    expect(res.body.data.total).toBe(2);
    expect(res.body.data.applications.map((item) => item.status).sort()).toEqual([
      'assigned',
      'report_received',
    ]);
  });

  it('filters by status and pages, and refuses bad values', async () => {
    const now = Date.now();
    for (let n = 0; n < 3; n += 1) {
      await quickApplication({
        status: 'assigned',
        assignedAgentId: agent._id,
        assignedAt: new Date(now - (10 - n) * 1000),
      });
    }
    const reported = await quickApplication({
      status: 'report_received',
      assignedAgentId: agent._id,
      assignedAt: new Date(now - 500),
    });

    const filtered = await list('?status=report_received');
    expect(filtered.body.data.total).toBe(1);
    expect(ids(filtered)).toEqual([String(reported._id)]);

    const first = await list('?pageSize=2&page=1');
    const second = await list('?pageSize=2&page=2');
    const third = await list('?pageSize=2&page=3');
    expect(first.body.data.total).toBe(4);
    expect(first.body.data.applications).toHaveLength(2);
    expect(second.body.data.applications).toHaveLength(2);
    expect(third.body.data.applications).toHaveLength(0);
    expect(new Set([...ids(first), ...ids(second)]).size).toBe(4);

    const bad = ['status=approved', 'status=weird', 'status=assigned&status=report_received', 'page=0', 'pageSize=51'];
    for (const query of bad) {
      const res = await list(`?${query}`);
      expect(res.status, query).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('never shows an application that was never submitted', async () => {
    await quickApplication({
      status: 'assigned',
      assignedAgentId: agent._id,
      assignedAt: new Date(),
      submittedAt: null,
    });
    expect((await list()).body.data.total).toBe(0);
  });

  it('stops showing a case the moment it is reassigned to someone else', async () => {
    const other = await makeAgent();
    const otherTokens = await sessionFor(other, 'agent');
    const application = await quickApplication({
      status: 'assigned',
      assignedAgentId: agent._id,
      assignedAt: new Date(),
    });
    expect(ids(await list())).toEqual([String(application._id)]);
    expect((await get(`/applications/${application._id}`)).status).toBe(200);

    await Application.updateOne({ _id: application._id }, { $set: { assignedAgentId: other._id } });
    expect((await list()).body.data.total).toBe(0);
    expect((await get(`/applications/${application._id}`)).status).toBe(404);
    expect((await get(`/applications/${application._id}`, otherTokens)).status).toBe(200);
  });
});

describe('the agent\'s detail', () => {
  it('shows the case with masked values, the applicant\'s name and phone, and less than a reviewer sees', async () => {
    const { vendor, application } = await submittedApplication();
    await User.updateOne({ _id: vendor._id }, { $set: { phone: '+2348077776666' } });
    await assignTo(application);

    const res = await get(`/applications/${application._id}`);
    expect(res.status).toBe(200);
    const view = res.body.data.application;

    expect(view).toMatchObject({
      id: String(application._id),
      status: 'assigned',
      personal: { idType: 'national_id', idNumber: { provided: true, masked: '****4567' } },
      business: { businessName: 'Vee Stores', categoryName: 'Electronics' },
      bank: { accountNumber: { provided: true, masked: '****6789' } },
      applicant: { firstName: 'Vee', lastName: 'Ndu', phone: '+2348077776666' },
      reports: [],
    });
    expect(Object.keys(view.applicant).sort()).toEqual(['firstName', 'lastName', 'phone']);
    expect(view.documents).toHaveLength(5);
    expect(view.requirements).toHaveLength(5);
    for (const entry of view.history) expect(Object.keys(entry).sort()).toEqual(['at', 'from', 'to']);
    for (const name of ['vendor', 'assignedAgent', 'assignedById', 'previousApplicationId', 'canEdit']) {
      expect(view[name], name).toBeUndefined();
    }
    expect(JSON.stringify(res.body)).not.toContain(vendor.email);
  });

  it('never contains a protected value or a storage detail', async () => {
    const { application } = await submittedApplication();
    await assignTo(application);

    const text = JSON.stringify((await get(`/applications/${application._id}`)).body);
    for (const secret of ['0123456789', 'A01234567', '99 Secret Road', '8031234567', '+2348031234567']) {
      expect(text, secret).not.toContain(secret);
    }
    expect(text).not.toMatch(/storageKey|contentHash|"slot"|Enc"/);
  });

  it('gives the same not-found answer for someone else\'s case, a draft, an unknown id and a bad id', async () => {
    const other = await makeAgent();
    const theirs = await quickApplication({
      status: 'assigned',
      assignedAgentId: other._id,
      assignedAt: new Date(),
    });
    const draft = await quickApplication({
      status: 'draft',
      submittedAt: null,
      assignedAgentId: agent._id,
    });

    const unknown = await get('/applications/000000000000000000000000');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');

    for (const id of [String(theirs._id), String(draft._id), 'not-an-id', '..%2F..%2Fetc']) {
      const res = await get(`/applications/${id}`);
      expect(res.status, id).toBe(404);
      expect(res.body, id).toEqual(unknown.body);
    }
  });
});

describe('who may use the agent routes', () => {
  it('refuses everyone who is not an agent at the agent portal, and anyone not signed in', async () => {
    const application = await quickApplication({
      status: 'assigned',
      assignedAgentId: agent._id,
      assignedAt: new Date(),
    });
    const staff = await makeReviewer('staff', ['applications.view', 'applications.assign']);
    const admin = await makeReviewer('admin', ['applications.view', 'applications.assign']);
    const outsiders = [
      staff.tokens,
      admin.tokens,
      await sessionFor(await makeUser('vendor')),
      await sessionFor(await makeUser('customer'), 'storefront'),
    ];
    for (const outsider of outsiders) {
      expect((await get('/applications', outsider)).status).toBe(403);
      expect((await get(`/applications/${application._id}`, outsider)).status).toBe(403);
    }

    const garbage = { ...tokens, access: 'garbage', refresh: 'garbage' };
    expect((await get('/applications', garbage)).status).toBe(401);

    const wrongPortal = await get('/applications', await sessionFor(agent, 'staff'));
    expect([401, 403]).toContain(wrongPortal.status);
  });

  it('changes nothing when it is read', async () => {
    const { application } = await submittedApplication();
    await assignTo(application);
    const before = await Application.findById(application._id).lean();
    const audit = await AuditLog.countDocuments();

    await get(`/applications/${application._id}`);
    await list();

    const after = await Application.findById(application._id).lean();
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    expect(after.status).toBe('assigned');
    expect(await AuditLog.countDocuments()).toBe(audit);
  });
});