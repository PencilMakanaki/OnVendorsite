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
import { normaliseName } from './application.checks.js';
import { call, fake, makeUser, resetVault, sessionFor, upload } from './application-test-helpers.js';
import { GUARANTORS, fillApplication } from './application-fixtures.js';

let vendor;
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
  vendor = await makeUser('vendor');
  tokens = await sessionFor(vendor);
  await call(tokens, 'post', '/vendor/application', {});
});

afterAll(async () => {
  await resetVault();
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const checks = (t = tokens) => call(t, 'get', '/vendor/application/checks');
const problemsOf = (res) => res.body.data.problems;
const codes = (res) => problemsOf(res).map((problem) => `${problem.code}:${problem.field}`).sort();

describe('the automated checks', () => {
  it('ask for everything on an empty draft, section by section', async () => {
    const res = await checks();
    expect(res.status).toBe(200);
    expect(res.body.data.ready).toBe(false);
    expect(problemsOf(res)).toHaveLength(27);

    const sections = [...new Set(problemsOf(res).map((problem) => problem.section))];
    expect(sections).toEqual(['personal', 'business', 'bank', 'guarantors', 'documents']);
    for (const problem of problemsOf(res)) {
      expect(Object.keys(problem).sort()).toEqual(['code', 'field', 'message', 'section']);
    }
  });

  it('say the application is ready when everything is filled in, with no TIN needed', async () => {
    await fillApplication(tokens);
    const res = await checks();
    expect(res.body.data).toEqual({ ready: true, problems: [] });
  });

  it('ask for a document that is missing', async () => {
    await fillApplication(tokens, { skip: ['cv'] });
    expect(codes(await checks())).toEqual(['MISSING_DOCUMENT:cv']);
  });

  it.each([
    ['drivers_licence', ['MISSING:idExpiry']],
    ['international_passport', ['MISSING:idExpiry']],
    ['voters_card', []],
    ['national_id', []],
  ])('handle a %s without an expiry date', async (idType, expected) => {
    await fillApplication(tokens);
    await Application.updateOne(
      { vendorId: vendor._id },
      { $set: { 'personal.idType': idType }, $unset: { 'personal.idExpiry': '' } }
    );
    expect(codes(await checks())).toEqual(expected);
  });

  it('refuse an expired ID, but accept one that expires today', async () => {
    await fillApplication(tokens);
    await Application.updateOne(
      { vendorId: vendor._id },
      { $set: { 'personal.idExpiry': new Date(Date.now() - 24 * 60 * 60 * 1000) } }
    );
    expect(codes(await checks())).toEqual(['ID_EXPIRED:idExpiry']);

    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    await Application.updateOne({ vendorId: vendor._id }, { $set: { 'personal.idExpiry': today } });
    expect((await checks()).body.data.ready).toBe(true);
  });

  it('notice two guarantors with the same name or the same phone number', async () => {
    await fillApplication(tokens);
    await call(tokens, 'post', '/vendor/application/guarantors', {
      first: GUARANTORS.first,
      second: { name: '  ADA   obi ', phone: '+2348031234567' },
    });
    expect(codes(await checks())).toEqual([
      'GUARANTOR_DUPLICATE:second.name',
      'GUARANTOR_DUPLICATE:second.phone',
    ]);
  });

  it('notice a guarantor who is the applicant, by name or by phone', async () => {
    await fillApplication(tokens);
    await User.updateOne({ _id: vendor._id }, { $set: { phone: '+2348031234567' } });
    await call(tokens, 'post', '/vendor/application/guarantors', {
      first: { ...GUARANTORS.first, name: 'vee   NDU' },
      second: GUARANTORS.second,
    });
    expect(codes(await checks())).toEqual([
      'GUARANTOR_IS_APPLICANT:first.name',
      'GUARANTOR_IS_APPLICANT:first.phone',
    ]);
  });

  it('notice one file used for two different documents', async () => {
    await fillApplication(tokens);
    const again = await upload(tokens, 'business_photo', fake.jpeg(1));
    expect(again.status).toBe(201);
    expect(codes(await checks())).toEqual(['DUPLICATE_FILE:duplicate']);
  });

  it('notice that the chosen category is no longer available', async () => {
    await fillApplication(tokens);
    await Category.updateOne({ slug: 'electronics' }, { $set: { active: false } });
    expect(codes(await checks())).toEqual(['CATEGORY_INACTIVE:categorySlug']);
  });

  it('treat a protected value that cannot be read as missing', async () => {
    await fillApplication(tokens);
    await Application.collection.updateOne(
      { vendorId: vendor._id },
      { $set: { 'bank.accountNumberEnc': 'f1:AAAA:AAAA:AAAA' } }
    );
    expect(codes(await checks())).toEqual(['MISSING:accountNumber']);
  });

  it('never repeat a stored value in what they say', async () => {
    await fillApplication(tokens, { skip: ['cv'] });
    await call(tokens, 'post', '/vendor/application/guarantors', {
      first: GUARANTORS.first,
      second: { name: 'Ada Obi', phone: '08031234567' },
    });
    const res = await checks();
    expect(problemsOf(res).length).toBeGreaterThan(1);

    const text = JSON.stringify(res.body);
    for (const secret of ['0123456789', 'A01234567', '99 Secret Road', '8031234567', '+2348031234567', 'Ada Obi']) {
      expect(text, secret).not.toContain(secret);
    }
  });

  it('are for signed-in vendors with an application only', async () => {
    const lonely = await sessionFor(await makeUser('vendor'));
    const none = await checks(lonely);
    expect(none.status).toBe(404);
    expect(none.body.error.code).toBe('NO_APPLICATION');

    expect((await checks({ ...tokens, access: 'garbage', refresh: 'garbage' })).status).toBe(401);
    const customer = await sessionFor(await makeUser('customer'), 'storefront');
    expect((await checks(customer)).status).toBe(403);
  });

  it('look only at the signed-in vendor\'s own application', async () => {
    const other = await sessionFor(await makeUser('vendor'));
    await call(other, 'post', '/vendor/application', {});
    await fillApplication(tokens);

    expect((await checks()).body.data.ready).toBe(true);
    const theirs = await checks(other);
    expect(theirs.body.data.ready).toBe(false);
    expect(problemsOf(theirs)).toHaveLength(27);
  });

  it('change nothing when they run', async () => {
    await fillApplication(tokens);
    const before = await Application.findOne({ vendorId: vendor._id }).lean();
    const documents = await VendorDocument.countDocuments();
    const audit = await AuditLog.countDocuments();

    await checks();
    await checks();

    const after = await Application.findOne({ vendorId: vendor._id }).lean();
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    expect(after.status).toBe('draft');
    expect(await VendorDocument.countDocuments()).toBe(documents);
    expect(await AuditLog.countDocuments()).toBe(audit);
  });

  it('compare names with case, spaces and accents folded', () => {
    expect(normaliseName('  ADA   Obi ')).toBe('ada obi');
    expect(normaliseName('Ａｄａ')).toBe('ada');
    expect(normaliseName(undefined)).toBe('');
    expect(normaliseName(null)).toBe('');
  });
});