import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { AuditLog } from './audit.model.js';
import { recordAudit } from './audit.service.js';

const REFUSAL = 'Audit records can be added but never changed or deleted.';
const staff = { _id: new mongoose.Types.ObjectId(), role: 'staff' };

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await AuditLog.syncIndexes();
});

// The raw driver is used here on purpose: the model itself refuses deletes.
beforeEach(async () => {
  await AuditLog.collection.deleteMany({});
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const record = (overrides = {}) =>
  recordAudit({
    actor: staff,
    action: 'document.viewed',
    targetType: 'document',
    targetId: 'doc-1',
    ...overrides,
  });

describe('recording', () => {
  it('records who did what, to which record, and when', async () => {
    const saved = await record({ details: { reason: 'review', pages: 2, flagged: false } });
    expect(String(saved.actorId)).toBe(String(staff._id));
    expect(saved.actorRole).toBe('staff');
    expect(saved.action).toBe('document.viewed');
    expect(saved.targetType).toBe('document');
    expect(saved.targetId).toBe('doc-1');
    expect(saved.details).toEqual({ reason: 'review', pages: 2, flagged: false });
    expect(Math.abs(saved.at.getTime() - Date.now())).toBeLessThan(5000);
  });

  it('records actions done by the system, with no actor, and turns an id into text', async () => {
    const id = new mongoose.Types.ObjectId();
    const saved = await record({ actor: null, action: 'application.created', targetType: 'application', targetId: id });
    expect(saved.actorId).toBeUndefined();
    expect(saved.actorRole).toBeUndefined();
    expect(saved.targetId).toBe(String(id));
  });

  it('refuses an unknown action, an unknown target type and a missing target id', async () => {
    await expect(record({ action: 'document.peeked' })).rejects.toThrow(/Unknown audit action/);
    await expect(record({ targetType: 'planet' })).rejects.toThrow(/Unknown audit target type/);
    for (const targetId of [undefined, null, '']) {
      await expect(record({ targetId })).rejects.toThrow(/target id/);
    }
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('refuses detail names that look like secrets or personal numbers', async () => {
    for (const name of ['password', 'otpCode', 'bankName', 'accountId', 'idNumber', 'tokenValue', 'recoveryUsed', 'apiKey', 'hashOf']) {
      await expect(record({ details: { [name]: 'x' } }), name).rejects.toThrow(/not allowed/);
    }
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('refuses details that are nested, too long, too many, odd or badly named', async () => {
    const tooMany = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`item${i}`, i]));
    const bad = [
      { details: { nested: { a: 1 } } },
      { details: { list: [1, 2] } },
      { details: { long: 'x'.repeat(201) } },
      { details: tooMany },
      { details: { count: Number.NaN } },
      { details: { '1bad': 'x' } },
      { details: { 'bad name': 'x' } },
      { details: ['not', 'an', 'object'] },
      { details: 'text' },
    ];
    for (const overrides of bad) {
      await expect(record(overrides)).rejects.toThrow();
    }
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('stores only a keyed hash of the address, never the address', async () => {
    const saved = await record({ ip: '203.0.113.7' });
    expect(saved.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(saved.toObject())).not.toContain('203.0.113.7');

    const same = await record({ ip: '203.0.113.7' });
    const other = await record({ ip: '203.0.113.8' });
    expect(same.ipHash).toBe(saved.ipHash);
    expect(other.ipHash).not.toBe(saved.ipHash);
  });
});

describe('append-only', () => {
  it('refuses every kind of update', async () => {
    const saved = await record();
    const attempts = [
      () => AuditLog.updateOne({ _id: saved._id }, { $set: { action: 'document.deleted' } }),
      () => AuditLog.updateMany({}, { $set: { actorRole: 'admin' } }),
      () => AuditLog.findOneAndUpdate({ _id: saved._id }, { $set: { targetId: 'other' } }),
      () => AuditLog.replaceOne({ _id: saved._id }, { action: 'document.viewed', targetType: 'document', targetId: 'x' }),
      () => AuditLog.findOneAndReplace({ _id: saved._id }, { action: 'document.viewed', targetType: 'document', targetId: 'x' }),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toThrow(REFUSAL);

    const stored = await AuditLog.findById(saved._id);
    expect(stored.action).toBe('document.viewed');
    expect(stored.targetId).toBe('doc-1');
  });

  it('refuses every kind of delete', async () => {
    const saved = await record();
    const attempts = [
      () => AuditLog.deleteOne({ _id: saved._id }),
      () => AuditLog.deleteMany({}),
      () => AuditLog.findOneAndDelete({ _id: saved._id }),
      () => saved.deleteOne(),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toThrow(REFUSAL);
    expect(await AuditLog.countDocuments()).toBe(1);
  });

  it('refuses to save changes to a record that is already stored', async () => {
    const saved = await record();
    const loaded = await AuditLog.findById(saved._id);
    loaded.action = 'document.deleted';
    loaded.targetId = 'other';
    await expect(loaded.save()).rejects.toThrow(REFUSAL);

    const stored = await AuditLog.findById(saved._id);
    expect(stored.action).toBe('document.viewed');
    expect(stored.targetId).toBe('doc-1');
  });

  it('keeps records in the order they were added', async () => {
    await record({ targetId: 'a' });
    await record({ targetId: 'b' });
    await record({ targetId: 'c' });
    const found = await AuditLog.find().sort({ at: 1 });
    expect(found.map((item) => item.targetId)).toEqual(['a', 'b', 'c']);
  });
});