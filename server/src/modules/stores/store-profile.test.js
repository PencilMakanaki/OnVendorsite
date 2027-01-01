import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { createApp } from '../../app.js';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { DEFAULT_RATE_LIMITS } from '../../config/rate-limits.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Category } from '../catalog/category.model.js';
import { seedDefaultCategories } from '../catalog/category.seed.js';
import { call, makeUser, sessionFor } from '../vendors/application-test-helpers.js';
import { makeAgent, makeReviewer } from '../vendors/review-test-helpers.js';
import { Store } from './store.model.js';
import { saveStoreProfile } from './store.service.js';

const MODELS = [User, Session, AuditLog, Category, Store, RateLimitCounter];
const PROFILE = { shortDescription: 'Phones and chargers.', about: 'We began in Ikeja.\n\nVisit us.' };
let vendor;
let tokens;
let counter = 0;

async function vendorWithStore(overrides = {}) {
  counter += 1;
  const user = await makeUser('vendor');
  await Store.create({
    vendorId: user._id,
    applicationId: new mongoose.Types.ObjectId(),
    name: 'Vee Stores',
    slug: `vee-stores-${counter}`,
    categorySlug: 'electronics',
    ...overrides,
  });
  return { user, tokens: await sessionFor(user) };
}

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  for (const model of MODELS) await model.syncIndexes();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  for (const model of MODELS) await model.collection.deleteMany({});
  await seedDefaultCategories();
  ({ user: vendor, tokens } = await vendorWithStore());
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const save = (body, t = tokens, options) => call(t, 'post', '/vendor/store/profile', body, options);
const stored = () => Store.findOne({ vendorId: vendor._id });
const audits = () => AuditLog.find({ action: 'store.profile_updated' });

describe('saving the store profile', () => {
  it('saves both texts, answers with the store, and audits which changed but not the texts', async () => {
    const res = await save(PROFILE);
    expect(res.status).toBe(200);
    expect(res.body.data.store).toMatchObject({ ...PROFILE, name: 'Vee Stores', categoryName: 'Electronics' });
    expect((await call(tokens, 'get', '/vendor/store')).body.data.store).toEqual(res.body.data.store);

    const [audit, ...more] = await audits();
    expect(more).toHaveLength(0);
    expect(audit).toMatchObject({ actorRole: 'vendor', targetType: 'store' });
    expect(audit.details).toEqual({ changed: 'shortDescription, about' });
    expect(JSON.stringify(audit)).not.toContain('Ikeja');
  });

  it('records only a real change, and lets a text be cleared', async () => {
    await save(PROFILE);
    expect((await save(PROFILE)).status).toBe(200);
    expect(await audits()).toHaveLength(1);

    const res = await save({ ...PROFILE, about: '  ' });
    expect(res.body.data.store.about).toBe('');
    expect((await audits()).at(-1).details).toEqual({ changed: 'about' });
  });

  it('tidies spaces and line endings, and keeps markup as plain text', async () => {
    await save({ shortDescription: '  Phones\r\nand   more ', about: ' One\r\nTwo <b>bold</b> ' });
    const store = await stored();
    expect(store.shortDescription).toBe('Phones and more');
    expect(store.about).toBe('One\nTwo <b>bold</b>');
  });

  it('accepts texts of exactly the limit and refuses one more', async () => {
    const full = { shortDescription: 'a'.repeat(160), about: '₦'.repeat(1500) };
    expect((await save(full)).status).toBe(200);
    for (const [field, max] of [['shortDescription', 160], ['about', 1500]]) {
      const res = await save({ ...full, [field]: 'b'.repeat(max + 1) });
      expect(res.status, field).toBe(400);
      expect(res.body.error.fields[field]).toContain(`${max} characters or fewer`);
    }
    expect((await stored()).about).toBe(full.about);
  });

  it('refuses missing or wrong values and every locked detail, and changes nothing', async () => {
    for (const body of [
      {},
      { about: 'Only one' },
      { ...PROFILE, about: null },
      { ...PROFILE, about: { $gt: '' } },
      { ...PROFILE, about: 'bad\u0000text' },
      { ...PROFILE, name: 'New name' },
      { ...PROFILE, slug: 'new-slug' },
      { ...PROFILE, categorySlug: 'fashion' },
      { ...PROFILE, status: 'active' },
      { ...PROFILE, vendorId: 'x' },
    ]) {
      expect((await save(body)).status, JSON.stringify(body)).toBe(400);
    }
    const store = await stored();
    expect(store.shortDescription).toBeUndefined();
    expect(store.name).toBe('Vee Stores');
    expect(await audits()).toHaveLength(0);
  });
});

describe('who can save it', () => {
  it('refuses a vendor with no store and a suspended store', async () => {
    const none = await save(PROFILE, await sessionFor(await makeUser('vendor')));
    expect(none.status).toBe(403);
    expect(none.body.error.code).toBe('NO_STORE');

    await Store.updateOne({ vendorId: vendor._id }, { $set: { status: 'suspended' } });
    const suspended = await save(PROFILE);
    expect(suspended.status).toBe(403);
    expect(suspended.body.error.code).toBe('STORE_SUSPENDED');
    // The save itself checks again, in case the store is suspended between the two checks.
    expect(await saveStoreProfile({ vendor, data: PROFILE })).toEqual({ status: 'not_active' });
    expect((await stored()).about).toBeUndefined();
  });

  it("changes only the signed-in vendor's own store", async () => {
    const other = await vendorWithStore();
    await save(PROFILE, other.tokens);
    expect((await stored()).about).toBeUndefined();
    expect((await Store.findOne({ vendorId: other.user._id })).about).toBe(PROFILE.about);
  });

  it('refuses other roles, no login and a missing security token', async () => {
    const staff = (await makeReviewer('staff', ['vendors.approve'])).tokens;
    const agent = await sessionFor(await makeAgent(), 'agent');
    for (const t of [staff, agent]) expect((await save(PROFILE, t)).status).toBe(403);
    expect((await save(PROFILE, { portal: 'vendor', access: 'x', refresh: 'x' })).status).toBe(401);
    expect((await save(PROFILE, tokens, { csrf: null })).status).toBe(403);
    expect((await stored()).about).toBeUndefined();
  });

  it('undoes the save when the audit record cannot be written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    expect((await save(PROFILE)).status).toBe(500);
    expect((await stored()).about).toBeUndefined();
  });

  it('limits how often it can be saved', async () => {
    const application = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, applicationSave: { windowSeconds: 3600, max: 2 } },
    });
    const codes = [];
    for (let i = 0; i < 3; i += 1) codes.push((await save(PROFILE, tokens, { application })).status);
    expect(codes).toEqual([200, 200, 429]);
  });
});
