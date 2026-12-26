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
import { makeUser, resetVault, sessionFor } from './application-test-helpers.js';
import { makeAgent, makeReviewer, quickApplication, review, submittedApplication } from './review-test-helpers.js';

let reviewer;

const VALUES = {
  idNumber: 'A01234567',
  bankAccountNumber: '0123456789',
  guarantorFirstPhone: '+2348031234567',
  guarantorFirstAddress: '99 Secret Road, Ikeja',
  guarantorSecondPhone: '+2348099998888',
  guarantorSecondAddress: '7 Other Street, Yaba',
};
const REASONS = ['identity_check', 'bank_check', 'guarantor_contact', 'fraud_review', 'applicant_query'];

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
  reviewer = await makeReviewer('staff', ['applications.view', 'applications.reveal']);
});

afterAll(async () => {
  await resetVault();
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const reveal = (id, body, tokens = reviewer.tokens, options) =>
  review(tokens, 'post', `/applications/${id}/reveal`, body, options);
const audits = () => AuditLog.find({ action: 'sensitive.revealed' });

describe('revealing a full value', () => {
  it('gives each of the six values exactly, and records each one without the value', async () => {
    const { application } = await submittedApplication();

    for (const [field, value] of Object.entries(VALUES)) {
      const res = await reveal(application._id, { field, reason: 'identity_check' });
      expect(res.status, field).toBe(200);
      expect(res.body.data).toEqual({ field, reason: 'identity_check', value });
    }

    const entries = await audits();
    expect(entries).toHaveLength(6);
    for (const entry of entries) {
      expect(entry.actorRole).toBe('staff');
      expect(String(entry.actorId)).toBe(String(reviewer.user._id));
      expect(entry.targetType).toBe('application');
      expect(entry.targetId).toBe(String(application._id));
      expect(Object.keys(entry.details).sort()).toEqual(['field', 'reason']);
      expect(entry.ipHash).toMatch(/^[0-9a-f]{64}$/);
      const text = JSON.stringify(entry.toObject());
      for (const secret of Object.values(VALUES)) expect(text, secret).not.toContain(secret);
    }
    expect(entries.map((entry) => entry.details.field).sort()).toEqual(Object.keys(VALUES).sort());
  });

  it('accepts each of the five reasons and records which one was given', async () => {
    const { application } = await submittedApplication();
    for (const reason of REASONS) {
      expect((await reveal(application._id, { field: 'idNumber', reason })).status, reason).toBe(200);
    }
    const found = (await audits()).map((entry) => entry.details.reason).sort();
    expect(found).toEqual([...REASONS].sort());
  });

  it('shows nothing when the audit record cannot be written', async () => {
    const { application } = await submittedApplication();
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await reveal(application._id, { field: 'bankAccountNumber', reason: 'bank_check' });
    expect(res.status).toBe(500);
    const text = JSON.stringify(res.body);
    for (const secret of Object.values(VALUES)) expect(text, secret).not.toContain(secret);
    expect(await audits()).toHaveLength(0);
  });

  it('needs both permissions, with no admin bypass, and refuses everyone else', async () => {
    const { application, tokens: vendorTokens } = await submittedApplication();
    const body = { field: 'idNumber', reason: 'identity_check' };

    const lacking = [
      await makeReviewer('staff', ['applications.reveal']),
      await makeReviewer('staff', ['applications.view']),
      await makeReviewer('staff', ['applications.view', 'applications.assign', 'vendors.approve']),
      await makeReviewer('admin', []),
      await makeReviewer('admin', ['applications.view']),
      { tokens: await sessionFor(await makeAgent(), 'agent') },
      { tokens: vendorTokens },
      { tokens: await sessionFor(await makeUser('customer'), 'storefront') },
    ];
    for (const person of lacking) {
      const res = await reveal(application._id, body, person.tokens);
      expect(res.status).toBe(403);
      expect(JSON.stringify(res.body)).not.toContain(VALUES.idNumber);
    }

    const garbage = { ...reviewer.tokens, access: 'garbage', refresh: 'garbage' };
    expect((await reveal(application._id, body, garbage)).status).toBe(401);
    const noToken = await reveal(application._id, body, reviewer.tokens, { csrf: null });
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe('CSRF_TOKEN_INVALID');
    expect(await audits()).toHaveLength(0);

    const admin = await makeReviewer('admin', ['applications.view', 'applications.reveal']);
    const allowed = await reveal(application._id, body, admin.tokens);
    expect(allowed.status).toBe(200);
    expect((await audits())[0].actorRole).toBe('admin');
  });

  it('refuses bad bodies and records nothing', async () => {
    const { application } = await submittedApplication();
    const bad = [
      {},
      [],
      { field: 'idNumber' },
      { reason: 'identity_check' },
      { field: 'password', reason: 'identity_check' },
      { field: 'idNumber', reason: 'curiosity' },
      { field: 'idNumber', reason: 'identity_check', extra: true },
      { field: ['idNumber'], reason: 'identity_check' },
      { field: 'passwordHash', reason: 'fraud_review' },
    ];
    for (const body of bad) {
      const res = await reveal(application._id, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect(await audits()).toHaveLength(0);
  });

  it('gives one identical not-found answer for an unknown, never-submitted or badly formed application', async () => {
    const draft = await quickApplication({ status: 'draft', submittedAt: null });
    const body = { field: 'idNumber', reason: 'identity_check' };

    const unknown = await reveal('000000000000000000000000', body);
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');

    for (const id of [String(draft._id), 'not-an-id', '..%2F..%2Fetc']) {
      const res = await reveal(id, body);
      expect(res.status, id).toBe(404);
      expect(res.body, id).toEqual(unknown.body);
    }
    expect(await audits()).toHaveLength(0);
  });

  it('says a value was not provided, and records nothing', async () => {
    const empty = await quickApplication({ status: 'awaiting_assignment' });
    for (const field of Object.keys(VALUES)) {
      const res = await reveal(empty._id, { field, reason: 'identity_check' });
      expect(res.status, field).toBe(409);
      expect(res.body.error.code).toBe('NOT_PROVIDED');
    }
    expect(await audits()).toHaveLength(0);
  });

  it('answers 500 and records nothing for a value that cannot be read, without naming it', async () => {
    const { application } = await submittedApplication();
    await Application.collection.updateOne(
      { _id: application._id },
      { $set: { 'bank.accountNumberEnc': 'f1:AAAA:AAAA:AAAA' } }
    );
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await reveal(application._id, { field: 'bankAccountNumber', reason: 'bank_check' });
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('VALUE_UNAVAILABLE');
    expect(await audits()).toHaveLength(0);

    expect(errors).toHaveBeenCalled();
    const logged = JSON.stringify(errors.mock.calls);
    for (const secret of Object.values(VALUES)) expect(logged, secret).not.toContain(secret);
  });

  it('refuses a value that was moved to another field, and shows nothing of the other value', async () => {
    const { application } = await submittedApplication();
    const stored = await Application.collection.findOne({ _id: application._id });
    await Application.collection.updateOne(
      { _id: application._id },
      { $set: { 'bank.accountNumberEnc': stored.personal.idNumberEnc } }
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await reveal(application._id, { field: 'bankAccountNumber', reason: 'bank_check' });
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('VALUE_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toContain(VALUES.idNumber);
    expect(await audits()).toHaveLength(0);
  });

  it('answers with the field, the reason and the one value only', async () => {
    const { application } = await submittedApplication();
    const res = await reveal(application._id, { field: 'idNumber', reason: 'identity_check' });

    expect(Object.keys(res.body.data).sort()).toEqual(['field', 'reason', 'value']);
    const text = JSON.stringify(res.body);
    for (const [field, value] of Object.entries(VALUES)) {
      if (field !== 'idNumber') expect(text, field).not.toContain(value);
    }
    expect(res.headers['cache-control']).toContain('no-store');
  });

  it('changes nothing about the application', async () => {
    const { application } = await submittedApplication();
    const before = await Application.findById(application._id).lean();

    await reveal(application._id, { field: 'guarantorFirstPhone', reason: 'guarantor_contact' });

    const after = await Application.findById(application._id).lean();
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    expect(after.status).toBe(before.status);
    expect(after.history).toHaveLength(before.history.length);
  });

  it('is limited per address, to the lower of 30 and the configured limit', async () => {
    const limited = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, applicationSave: { windowSeconds: 3600, max: 2 } },
    });
    const { application } = await submittedApplication();
    const go = () =>
      reveal(application._id, { field: 'idNumber', reason: 'identity_check' }, reviewer.tokens, {
        application: limited,
      });

    expect((await go()).status).toBe(200);
    expect((await go()).status).toBe(200);
    const blocked = await go();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(await audits()).toHaveLength(2);
  });
});