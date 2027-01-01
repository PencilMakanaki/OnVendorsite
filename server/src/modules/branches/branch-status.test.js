import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Store } from '../stores/store.model.js';
import { Branch } from './branch.model.js';
import { createApp } from '../../app.js';
import { DEFAULT_RATE_LIMITS } from '../../config/rate-limits.js';
import { makeUser, sessionFor } from '../vendors/application-test-helpers.js';
import { makeAgent, makeReviewer } from '../vendors/review-test-helpers.js';
import { closeBranch } from './branch.service.js';
import { added, branchBody, branches, listOf, vendorWithStore } from './branch-test-helpers.js';

const MODELS = [User, Session, AuditLog, Store, Branch, RateLimitCounter];
let tokens;
let store;
let vendor;

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  for (const model of MODELS) await model.syncIndexes();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  for (const model of MODELS) await model.collection.deleteMany({});
  ({ tokens, store, user: vendor } = await vendorWithStore());
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const change = (id, action, t = tokens) => branches(t, `/${id}/${action}`, {});
// Name, status and whether it is the main one, in the order the vendor sees them.
const summary = async () =>
  (await listOf(tokens)).body.data.branches.map(
    (item) => `${item.name} ${item.status}${item.main ? ' main' : ''}`
  );
const three = async () => [
  await added(tokens, { name: 'A' }),
  await added(tokens, { name: 'B' }),
  await added(tokens, { name: 'C' }),
];

describe('the main branch', () => {
  it('is the first one until the vendor chooses another open one', async () => {
    const [, b, c] = await three();
    expect(await summary()).toEqual(['A open main', 'B open', 'C open']);
    expect((await change(c.id, 'make-main')).body.data.branch.main).toBe(true);
    expect(await summary()).toEqual(['C open main', 'A open', 'B open']);
    expect(await AuditLog.countDocuments({ action: 'branch.made_main' })).toBe(1);

    await change(b.id, 'close');
    const refused = await change(b.id, 'make-main');
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('BRANCH_CLOSED');
    expect(await summary()).toEqual(['C open main', 'A open', 'B closed']);
  });

  it('cannot be closed while another is open, but can when it is the only open one', async () => {
    const [a, b, c] = await three();
    const refused = await change(a.id, 'close');
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('MAIN_BRANCH');
    for (const branch of [b, c, a]) expect((await change(branch.id, 'close')).status).toBe(200);
    expect(await summary()).toEqual(['A closed', 'B closed', 'C closed']);

    // With none open, the next one opened becomes the main one.
    expect((await change(b.id, 'reopen')).body.data.branch.main).toBe(true);
    await change(a.id, 'reopen');
    expect(await summary()).toEqual(['B open main', 'A open', 'C closed']);
  });

  it('is never doubled or lost when changes arrive at the same moment', async () => {
    const firsts = await Promise.all(['A', 'B', 'C'].map((name) => added(tokens, { name })));
    expect(firsts.filter((item) => item.main)).toHaveLength(1);

    const [main, x, y] = [...firsts].sort((a, b) => Number(b.main) - Number(a.main));
    await Promise.all([change(x.id, 'make-main'), change(y.id, 'make-main'), change(main.id, 'close')]);
    expect(await Branch.countDocuments({ storeId: store._id, main: true, status: 'open' })).toBe(1);
  });

  it('cannot be doubled even by writing straight to the database', async () => {
    await added(tokens);
    const other = await added(tokens, { name: 'B' });
    await expect(Branch.updateOne({ _id: other.id }, { $set: { main: true } })).rejects.toMatchObject({ code: 11000 });
  });
});

describe('closing and reopening', () => {
  it('can be repeated safely, and audits only real changes', async () => {
    const { id } = await added(tokens);
    for (const action of ['close', 'close', 'reopen', 'reopen', 'make-main']) {
      expect((await change(id, action)).status, action).toBe(200);
    }
    const actions = (await AuditLog.find().sort({ _id: 1 })).map((entry) => entry.action);
    expect(actions).toEqual(['branch.added', 'branch.closed', 'branch.reopened']);
  });

  it('keeps the details of a closed branch, which can still be edited', async () => {
    const { id } = await added(tokens);
    await change(id, 'close');
    const res = await branches(tokens, `/${id}`, branchBody({ name: 'Old shop' }));
    expect(res.body.data.branch).toMatchObject({ name: 'Old shop', status: 'closed', main: false });
  });

  it('changes nothing when the audit record cannot be written', async () => {
    const { id } = await added(tokens);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    expect((await change(id, 'close')).status).toBe(500);
    expect(await summary()).toEqual(['Ikeja shop open main']);
  });
});

describe('who can use branches', () => {
  it("answers not found for another vendor's branch, an unknown one and a badly formed id", async () => {
    const other = await vendorWithStore();
    const theirs = await added(other.tokens);
    for (const id of [theirs.id, String(new mongoose.Types.ObjectId()), 'abcdefghijkl', '..%2F..%2Fetc']) {
      for (const path of ['', '/close', '/reopen', '/make-main']) {
        const res = await branches(tokens, `/${id}${path}`, path ? {} : branchBody());
        expect(res.status, `${id}${path}`).toBe(404);
      }
    }
    expect((await listOf(tokens)).body.data.branches).toEqual([]);
    expect((await Branch.findById(theirs.id)).status).toBe('open');
  });

  it('lets a suspended vendor look but change nothing', async () => {
    const { id } = await added(tokens);
    await Store.updateOne({ _id: store._id }, { $set: { status: 'suspended' } });
    const seen = await listOf(tokens);
    expect(seen.status).toBe(200);
    expect(seen.body.data).toMatchObject({ canEdit: false, branches: [{ id }] });

    const tries = [branches(tokens, '', branchBody({ name: 'B' })), branches(tokens, `/${id}`, branchBody())];
    for (const action of ['close', 'reopen', 'make-main']) tries.push(change(id, action));
    for (const res of await Promise.all(tries)) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('STORE_SUSPENDED');
    }
    // The change itself checks again, in case the store is suspended between the two checks.
    expect(await closeBranch({ vendor, branchId: id })).toEqual({ status: 'not_active' });
    expect((await Branch.findById(id)).status).toBe('open');
  });

  it('refuses vendors with no store, other roles, no login and a missing security token', async () => {
    const none = await sessionFor(await makeUser('vendor'));
    const staff = (await makeReviewer('staff', ['vendors.approve'])).tokens;
    const agent = await sessionFor(await makeAgent(), 'agent');
    for (const t of [none, staff, agent]) {
      expect((await listOf(t)).status).toBe(403);
      expect((await branches(t, '', branchBody())).status).toBe(403);
    }
    expect((await listOf({ portal: 'vendor', access: 'x', refresh: 'x' })).status).toBe(401);
    expect((await branches(tokens, '', branchBody(), { csrf: null })).status).toBe(403);
    expect(await Branch.countDocuments()).toBe(0);
  });

  it('refuses extra details on close, and limits how often branches can be changed', async () => {
    const { id } = await added(tokens);
    expect((await branches(tokens, `/${id}/close`, { main: true })).status).toBe(400);

    const application = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, applicationSave: { windowSeconds: 3600, max: 2 } },
    });
    await RateLimitCounter.deleteMany({});
    const codes = [];
    for (let i = 0; i < 3; i += 1) {
      codes.push((await branches(tokens, `/${id}/reopen`, {}, { application })).status);
    }
    expect(codes).toEqual([200, 200, 429]);
  });
});
