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
import { makeUser, resetVault, sessionFor } from './application-test-helpers.js';
import {
  makeAgent,
  makeReviewer,
  quickApplication,
  review,
  submittedApplication,
} from './review-test-helpers.js';

let staff;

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
  staff = await makeReviewer('staff', ['applications.view']);
});

afterAll(async () => {
  await resetVault();
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const list = (query = '') => review(staff.tokens, 'get', `/applications${query}`);
const ids = (res) => res.body.data.applications.map((item) => item.id);

describe('the reviewer list', () => {
  it('lists submitted applications oldest first, with only what a reviewer needs', async () => {
    const now = Date.now();
    const newest = await quickApplication({ submittedAt: new Date(now - 1000), businessName: 'Newest' });
    const oldest = await quickApplication({ submittedAt: new Date(now - 3000), businessName: 'Oldest' });
    const middle = await quickApplication({ submittedAt: new Date(now - 2000), businessName: 'Middle' });

    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ page: 1, pageSize: 20, total: 3 });
    expect(ids(res)).toEqual([String(oldest._id), String(middle._id), String(newest._id)]);

    const first = res.body.data.applications[0];
    expect(Object.keys(first).sort()).toEqual([
      'assignedAgent',
      'businessName',
      'id',
      'status',
      'submittedAt',
      'vendorName',
    ]);
    expect(first).toMatchObject({
      businessName: 'Oldest',
      status: 'awaiting_assignment',
      vendorName: 'Vee Ndu',
      assignedAgent: null,
    });
  });

  it('never lists drafts or applications that were never submitted', async () => {
    await quickApplication({ status: 'draft', submittedAt: null });
    const owner = await makeUser('vendor');
    await quickApplication({ vendor: owner, status: 'withdrawn', submittedAt: null });
    const visible = await quickApplication({});

    const res = await list();
    expect(res.body.data.total).toBe(1);
    expect(ids(res)).toEqual([String(visible._id)]);
  });

  it('filters by status and pages through the results', async () => {
    const now = Date.now();
    for (let n = 0; n < 3; n += 1) {
      await quickApplication({ submittedAt: new Date(now - (10 - n) * 1000) });
    }
    const approved = await quickApplication({ status: 'approved', submittedAt: new Date(now - 500) });

    const filtered = await list('?status=approved');
    expect(filtered.body.data.total).toBe(1);
    expect(ids(filtered)).toEqual([String(approved._id)]);

    const first = await list('?pageSize=2&page=1');
    const second = await list('?pageSize=2&page=2');
    const third = await list('?pageSize=2&page=3');
    expect(first.body.data).toMatchObject({ total: 4, page: 1, pageSize: 2 });
    expect(first.body.data.applications).toHaveLength(2);
    expect(second.body.data.applications).toHaveLength(2);
    expect(third.body.data.applications).toHaveLength(0);
    expect(new Set([...ids(first), ...ids(second)]).size).toBe(4);
  });

  it('refuses a bad status or bad paging values', async () => {
    const bad = [
      'status=weird',
      'status=a&status=b',
      'status=',
      'page=0',
      'page=-1',
      'page=abc',
      'page=1.5',
      'pageSize=0',
      'pageSize=51',
      'pageSize=x',
    ];
    for (const query of bad) {
      const res = await list(`?${query}`);
      expect(res.status, query).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('shows who an application is assigned to', async () => {
    const agent = await makeAgent({ firstName: 'Kemi', lastName: 'Ade' });
    await quickApplication({ status: 'assigned', assignedAgentId: agent._id });

    const res = await list();
    expect(res.body.data.applications[0].assignedAgent).toEqual({ id: String(agent._id), name: 'Kemi Ade' });
  });
});

describe('the reviewer detail', () => {
  it('shows the application with masked values, the applicant, the documents and the history', async () => {
    const { vendor, application } = await submittedApplication();
    const res = await review(staff.tokens, 'get', `/applications/${application._id}`);
    expect(res.status).toBe(200);

    const view = res.body.data.application;
    expect(view).toMatchObject({
      id: String(application._id),
      status: 'awaiting_assignment',
      personal: { idType: 'national_id', idNumber: { provided: true, masked: '****4567' } },
      business: { businessName: 'Vee Stores', categoryName: 'Electronics' },
      bank: { bankName: 'First Example Bank', accountNumber: { provided: true, masked: '****6789' } },
      vendor: { id: String(vendor._id), firstName: 'Vee', lastName: 'Ndu', email: vendor.email, phone: null },
      assignedAgent: null,
    });
    expect(view.guarantors.first).toMatchObject({ name: 'Ada Obi', phone: { provided: true, masked: '****4567' } });
    expect(view.canEdit).toBeUndefined();
    expect(view.documents).toHaveLength(5);
    expect(view.requirements).toHaveLength(5);
    expect(view.history).toHaveLength(1);
    expect(view.history[0]).toMatchObject({
      from: 'draft',
      to: 'awaiting_assignment',
      byRole: 'vendor',
      byId: String(vendor._id),
    });
  });

  it('never contains a protected value or a storage detail', async () => {
    const { application } = await submittedApplication();
    const res = await review(staff.tokens, 'get', `/applications/${application._id}`);
    const text = JSON.stringify(res.body);

    for (const secret of ['0123456789', 'A01234567', '99 Secret Road', '8031234567', '+2348031234567']) {
      expect(text, secret).not.toContain(secret);
    }
    expect(text).not.toMatch(/storageKey|contentHash|"slot"|Enc"/);
  });

  it('answers not found for a draft, an unknown id and a badly formed id', async () => {
    const draft = await quickApplication({ status: 'draft', submittedAt: null });
    for (const id of [String(draft._id), '000000000000000000000000', 'not-an-id']) {
      const res = await review(staff.tokens, 'get', `/applications/${id}`);
      expect(res.status, id).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
  });

  it('changes nothing when it is read', async () => {
    const { application } = await submittedApplication();
    const before = await Application.findById(application._id).lean();
    const audit = await AuditLog.countDocuments();

    await review(staff.tokens, 'get', `/applications/${application._id}`);
    await list();

    const after = await Application.findById(application._id).lean();
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    expect(after.status).toBe(before.status);
    expect(await AuditLog.countDocuments()).toBe(audit);
  });
});

describe('who may look', () => {
  it('refuses staff without the permission, and has no admin bypass', async () => {
    const application = await quickApplication();
    const without = [
      await makeReviewer('staff', []),
      await makeReviewer('staff', ['applications.assign']),
      await makeReviewer('admin', []),
    ];
    for (const person of without) {
      expect((await review(person.tokens, 'get', '/applications')).status).toBe(403);
      expect((await review(person.tokens, 'get', `/applications/${application._id}`)).status).toBe(403);
    }
  });

  it('refuses vendors, customers and agents, and anyone not signed in', async () => {
    const application = await quickApplication();
    const outsiders = [
      await sessionFor(await makeUser('vendor')),
      await sessionFor(await makeUser('customer'), 'storefront'),
      await sessionFor(await makeAgent(), 'agent'),
    ];
    for (const tokens of outsiders) {
      expect((await review(tokens, 'get', '/applications')).status).toBe(403);
      expect((await review(tokens, 'get', `/applications/${application._id}`)).status).toBe(403);
    }

    const garbage = { ...staff.tokens, access: 'garbage', refresh: 'garbage' };
    expect((await review(garbage, 'get', '/applications')).status).toBe(401);
  });

  it('lets an admin who holds the permission in', async () => {
    const admin = await makeReviewer('admin', ['applications.view']);
    await quickApplication();
    const res = await review(admin.tokens, 'get', '/applications');
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(1);
  });
});