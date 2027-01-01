import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Store } from '../stores/store.model.js';
import { Branch } from './branch.model.js';
import { added, branchBody, branches, listOf, vendorWithStore, weekHours } from './branch-test-helpers.js';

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

const add = (overrides) => branches(tokens, '', branchBody(overrides));
const audits = (action) => AuditLog.find({ action });
const address = (overrides) => ({ ...branchBody().address, ...overrides });

describe('adding a branch', () => {
  it('saves it as open, main and not checked, and answers with what was saved', async () => {
    const res = await add({ name: '  Ikeja   shop ', email: 'Shop@Example.com' });
    expect(res.status).toBe(201);
    const { id, ...branch } = res.body.data.branch;
    expect(branch).toEqual({
      ...branchBody(),
      phone: '+2348031234567',
      email: 'shop@example.com',
      status: 'open',
      main: true,
      checkStatus: 'not_checked',
    });
    expect((await listOf(tokens)).body.data).toEqual({ branches: [{ id, ...branch }], limit: 20, canEdit: true });

    const [audit] = await audits('branch.added');
    expect(audit).toMatchObject({ actorRole: 'vendor', targetType: 'branch', targetId: id });
    expect(String(audit.actorId)).toBe(String(vendor._id));
    expect(audit.details).toEqual({ storeId: String(store._id), main: true });
  });

  it('stores the location so that nearby branches can be found', async () => {
    await add();
    const near = (longitude, latitude) =>
      Branch.find({
        location: {
          $near: { $geometry: { type: 'Point', coordinates: [longitude, latitude] }, $maxDistance: 2000 },
        },
      });
    expect(await near(3.352, 6.602)).toHaveLength(1);
    expect(await near(7.49, 9.06)).toHaveLength(0);
  });

  it('refuses a name already used in this store, whatever the capitals, but not in another', async () => {
    await add();
    const res = await add({ name: 'IKEJA SHOP' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BRANCH_NAME_TAKEN');
    expect(res.body.error.fields.name).toBeDefined();
    expect((await branches((await vendorWithStore()).tokens, '', branchBody())).status).toBe(201);
  });

  it('allows 20 branches and no more, even when two arrive at once', async () => {
    const first = await added(tokens);
    const { _id, ...copy } = (await Branch.findById(first.id)).toObject();
    await Branch.insertMany(
      Array.from({ length: 18 }, (_, i) => ({ ...copy, main: false, name: `B${i}`, nameKey: `b${i}` }))
    );
    const results = await Promise.all([add({ name: 'X' }), add({ name: 'Y' })]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(results.find((res) => res.status === 409).body.error.code).toBe('BRANCH_LIMIT');
    expect(await Branch.countDocuments({ storeId: store._id })).toBe(20);
  });

  it('accepts hours past midnight, and refuses hours that make no sense', async () => {
    const late = { kind: 'hours', open: '18:00', close: '02:00' };
    expect((await add({ hours: weekHours({ friday: late }) })).status).toBe(201);
    for (const [day, field] of [
      [{ kind: 'hours', open: '09:00', close: '09:00' }, 'hours.monday.close'],
      [{ kind: 'hours', open: '20:00', close: '09:30' }, 'hours.monday.close'],
      [{ kind: 'hours', open: '09:15', close: '18:00' }, 'hours.monday.open'],
      [{ kind: 'hours', open: '24:00', close: '18:00' }, 'hours.monday.open'],
      [{ kind: 'hours', open: '09:00' }, 'hours.monday.close'],
      [{ kind: 'sometimes' }, 'hours.monday.kind'],
      [undefined, 'hours.monday'],
    ]) {
      const res = await add({ name: 'Other', hours: weekHours({ monday: day }) });
      expect(res.status, JSON.stringify(day)).toBe(400);
      expect(Object.keys(res.body.error.fields), JSON.stringify(day)).toContain(field);
    }
    const sunday = await add({ name: 'Other', hours: weekHours({ sunday: { kind: 'hours', open: '20:00', close: '10:00' } }) });
    expect(sunday.body.error.fields['hours.sunday.close']).toContain('already opened');

    // A missing time is the only problem named, not the day before it as well.
    const nextMorning = { kind: 'hours', open: '20:00', close: '08:30' };
    const missing = weekHours({ sunday: nextMorning, monday: { kind: 'hours', open: '', close: '18:00' } });
    const res = await add({ name: 'Other', hours: missing });
    expect(Object.keys(res.body.error.fields)).toEqual(['hours.monday.open']);
  });

  it('refuses missing, wrong and unknown details, naming the field', async () => {
    for (const [overrides, field] of [
      [{ name: ' ' }, 'name'],
      [{ name: 'a'.repeat(101) }, 'name'],
      [{ name: { $gt: '' } }, 'name'],
      [{ address: address({ line1: '' }) }, 'address.line1'],
      [{ address: address({ city: undefined }) }, 'address.city'],
      [{ address: address({ state: 'Atlantis' }) }, 'address.state'],
      [{ address: undefined }, 'address'],
      [{ location: { latitude: 3.35, longitude: 6.6 } }, 'location.latitude'],
      [{ location: { latitude: 6.6, longitude: 51 } }, 'location.longitude'],
      [{ location: { latitude: '6.6', longitude: 3.3 } }, 'location.latitude'],
      [{ location: undefined }, 'location'],
      [{ phone: '123' }, 'phone'],
      [{ email: 'nope' }, 'email'],
      [{ email: undefined }, 'email'],
      [{ hours: undefined }, 'hours'],
      [{ main: true }, '_request'],
      [{ status: 'closed' }, '_request'],
      [{ checkStatus: 'checked' }, '_request'],
      [{ storeId: 'x' }, '_request'],
    ]) {
      const res = await add(overrides);
      expect(res.status, JSON.stringify(overrides)).toBe(400);
      expect(Object.keys(res.body.error.fields), JSON.stringify(overrides)).toContain(field);
    }
    expect(await Branch.countDocuments()).toBe(0);
  });
});

describe('editing a branch', () => {
  const edit = (id, overrides) => branches(tokens, `/${id}`, branchBody(overrides));

  it('saves changes and audits which details changed, never what they say', async () => {
    const { id } = await added(tokens, { email: 'shop@example.com' });
    const res = await edit(id, { phone: '08039999999', address: address({ city: 'Yaba' }) });
    expect(res.status).toBe(200);
    expect(res.body.data.branch).toMatchObject({ id, phone: '+2348039999999', email: '', main: true });
    const [audit] = await audits('branch.updated');
    expect(audit.details).toEqual({ storeId: String(store._id), changed: 'address, phone, email' });
    expect(JSON.stringify(audit)).not.toMatch(/Yaba|9999999/);
  });

  it('records nothing when nothing changed, and can keep or recapitalise its own name', async () => {
    const { id } = await added(tokens);
    expect((await edit(id)).status).toBe(200);
    expect(await audits('branch.updated')).toHaveLength(0);
    expect((await edit(id, { name: 'IKEJA Shop' })).body.data.branch.name).toBe('IKEJA Shop');
    await added(tokens, { name: 'Yaba shop' });
    expect((await edit(id, { name: 'yaba shop' })).status).toBe(409);
  });

  it('changes nothing when the audit record cannot be written', async () => {
    const { id } = await added(tokens);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    expect((await edit(id, { name: 'New name' })).status).toBe(500);
    expect((await Branch.findById(id)).name).toBe('Ikeja shop');
  });
});
