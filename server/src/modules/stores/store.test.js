import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { getEmailProvider } from '../../providers/email/index.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { requireActiveStore } from '../../middleware/require-active-store.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Category } from '../catalog/category.model.js';
import { seedDefaultCategories } from '../catalog/category.seed.js';
import { Application } from '../vendors/application.model.js';
import { VendorDocument } from '../vendors/document.model.js';
import { call, makeUser, resetVault, sessionFor } from '../vendors/application-test-helpers.js';
import {
  makeAgent,
  makeReviewer,
  quickApplication,
  review,
  submittedApplication,
} from '../vendors/review-test-helpers.js';
import { Store } from './store.model.js';
import { createStoreForApplication } from './store.service.js';

const MODELS = [User, Session, Application, VendorDocument, AuditLog, Category, Store, RateLimitCounter];
let staff;

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  for (const model of MODELS) await model.syncIndexes();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  for (const model of MODELS) await model.collection.deleteMany({});
  await resetVault();
  getEmailProvider().clear();
  await seedDefaultCategories();
  staff = await makeReviewer('staff', ['vendors.approve']);
});

afterAll(async () => {
  await resetVault();
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const decide = (id, body = { decision: 'approve' }) =>
  review(staff.tokens, 'post', `/applications/${id}/decision`, body);
const reported = (overrides = {}) => quickApplication({ status: 'report_received', ...overrides });
const ownStore = (tokens) => call(tokens, 'get', '/vendor/store');

describe('creating the store on approval', () => {
  it('creates one active store, copies only public details, and audits it', async () => {
    const { vendor, tokens, application } = await submittedApplication();
    await Application.updateOne({ _id: application._id }, { $set: { status: 'report_received' } });
    expect((await decide(application._id)).status).toBe(200);

    const stores = await Store.find().lean();
    expect(stores).toHaveLength(1);
    expect(Object.keys(stores[0]).sort()).toEqual(
      ['__v', '_id', 'applicationId', 'categorySlug', 'createdAt', 'name', 'slug', 'status', 'updatedAt', 'vendorId']
    );
    expect(stores[0]).toMatchObject({
      name: 'Vee Stores',
      slug: 'vee-stores',
      categorySlug: 'electronics',
      status: 'active',
    });
    expect(String(stores[0].vendorId)).toBe(String(vendor._id));
    expect(String(stores[0].applicationId)).toBe(String(application._id));

    const audit = await AuditLog.find({ action: 'store.created' });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actorRole: 'staff', targetType: 'store', targetId: String(stores[0]._id) });
    expect(audit[0].details).toEqual({ applicationId: String(application._id) });

    const res = await ownStore(tokens);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data.store).toEqual({
      id: String(stores[0]._id),
      name: 'Vee Stores',
      slug: 'vee-stores',
      categorySlug: 'electronics',
      categoryName: 'Electronics',
      shortDescription: '',
      about: '',
      logo: null,
      banner: null,
      status: 'active',
      createdAt: stores[0].createdAt.toISOString(),
    });
  });

  it('creates nothing for a rejection or a request for changes', async () => {
    for (const decision of ['reject', 'request_changes']) {
      const application = await reported();
      expect((await decide(application._id, { decision, message: 'Not yet.' })).status).toBe(200);
    }
    expect(await Store.countDocuments()).toBe(0);
  });

  it('numbers stores that share a name, in turn and at the same time', async () => {
    const first = await reported();
    expect((await decide(first._id)).status).toBe(200);

    const others = [await reported(), await reported(), await reported()];
    const results = await Promise.all(others.map((item) => decide(item._id)));
    expect(results.map((res) => res.status)).toEqual([200, 200, 200]);

    const slugs = (await Store.find()).map((store) => store.slug).sort();
    expect(slugs).toEqual(['quick-stores', 'quick-stores-2', 'quick-stores-3', 'quick-stores-4']);
  });

  it('creates one store when the same approval arrives twice at once', async () => {
    const application = await reported();
    const results = await Promise.all([decide(application._id), decide(application._id)]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(await Store.countDocuments()).toBe(1);
  });

  it('undoes the approval, and sends nothing, when the store or its audit record fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const realCreate = AuditLog.create.bind(AuditLog);
    const breakers = [
      () => vi.spyOn(Store, 'create').mockRejectedValueOnce(new Error('store down')),
      () =>
        vi.spyOn(AuditLog, 'create').mockImplementation((records, options) => {
          if (records[0].action === 'store.created') throw new Error('audit down');
          return realCreate(records, options);
        }),
    ];
    for (const breakIt of breakers) {
      const application = await reported();
      const spy = breakIt();
      expect((await decide(application._id)).status).toBe(500);
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();

      expect((await Application.findById(application._id)).status).toBe('report_received');
      expect(await Store.countDocuments()).toBe(0);
      expect(await AuditLog.countDocuments()).toBe(0);
      expect(getEmailProvider().sent).toHaveLength(0);
    }
  });

  it('allows one store per vendor, and refuses to work outside a transaction', async () => {
    const application = await reported();
    await decide(application._id);
    const { vendorId } = application;
    await expect(
      Store.create({ vendorId, applicationId: application._id, name: 'B', slug: 'b', categorySlug: 'x' })
    ).rejects.toMatchObject({ code: 11000 });
    await expect(createStoreForApplication({ application, actor: staff.user })).rejects.toThrow('transaction');
  });
});

describe('reading your own store', () => {
  it('is null before approval, and never shows another vendor their store', async () => {
    const application = await reported();
    await decide(application._id);

    const other = await sessionFor(await makeUser('vendor'));
    const res = await ownStore(other);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ store: null });
  });

  it('refuses other roles and people who are not logged in', async () => {
    const agent = await sessionFor(await makeAgent(), 'agent');
    const customer = await sessionFor(await makeUser('customer'), 'storefront');
    for (const tokens of [staff.tokens, agent, customer]) {
      expect((await ownStore(tokens)).status, tokens.portal).toBe(403);
    }
    expect((await ownStore({ portal: 'vendor', access: 'x', refresh: 'x' })).status).toBe(401);
  });
});

describe('requireActiveStore', () => {
  async function run(user) {
    const req = { auth: { user } };
    const res = {
      status(code) {
        this.code = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    const next = vi.fn();
    await requireActiveStore(req, res, next);
    return { req, res, next };
  }

  it('lets an active store through and hands it on', async () => {
    const vendor = await makeUser('vendor');
    await decide((await reported({ vendor }))._id);
    const { req, next } = await run(vendor);
    expect(next).toHaveBeenCalledWith();
    expect(String(req.store.vendorId)).toBe(String(vendor._id));
  });

  it('refuses a vendor with no store, and a suspended store that its owner can still see', async () => {
    const vendor = await makeUser('vendor');
    const none = await run(vendor);
    expect(none.res.code).toBe(403);
    expect(none.res.body.error.code).toBe('NO_STORE');
    expect(none.next).not.toHaveBeenCalled();

    await decide((await reported({ vendor }))._id);
    await Store.updateOne({ vendorId: vendor._id }, { $set: { status: 'suspended' } });
    const suspended = await run(vendor);
    expect(suspended.res.code).toBe(403);
    expect(suspended.res.body.error.code).toBe('STORE_SUSPENDED');
    expect(suspended.next).not.toHaveBeenCalled();
    expect((await ownStore(await sessionFor(vendor))).body.data.store.status).toBe('suspended');
  });
});
