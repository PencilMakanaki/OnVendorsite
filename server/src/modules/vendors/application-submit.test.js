import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { getEmailProvider } from '../../providers/email/index.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Category } from '../catalog/category.model.js';
import { seedDefaultCategories } from '../catalog/category.seed.js';
import { Application } from './application.model.js';
import { VendorDocument } from './document.model.js';
import { APPLICATION_SUBMITTED_SUBJECT } from './vendor-notifications.js';
import { call, fake, makeUser, resetVault, sessionFor, upload } from './application-test-helpers.js';
import { fillApplication } from './application-fixtures.js';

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
  vi.restoreAllMocks();
  await User.deleteMany({});
  await Session.deleteMany({});
  await Application.deleteMany({});
  await VendorDocument.deleteMany({});
  await RateLimitCounter.deleteMany({});
  await Category.deleteMany({});
  await AuditLog.collection.deleteMany({});
  await resetVault();
  getEmailProvider().clear();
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

const submit = (t = tokens, options) => call(t, 'post', '/vendor/application/submit', {}, options);
const emailsTo = (to, subject) =>
  getEmailProvider().sent.filter((message) => message.to === to && message.subject === subject);
const stored = () => Application.findOne({ vendorId: vendor._id });

describe('submitting an application', () => {
  it('submits a complete application, records the change and sends a receipt', async () => {
    await fillApplication(tokens);
    const res = await submit();
    expect(res.status).toBe(200);
    expect(res.body.data.application).toMatchObject({ status: 'awaiting_assignment', canEdit: false });

    const application = await stored();
    expect(application.status).toBe('awaiting_assignment');
    expect(application.live).toBe(true);
    expect(application.submittedAt).toBeInstanceOf(Date);

    const history = application.toObject().history;
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ from: 'draft', to: 'awaiting_assignment', byRole: 'vendor' });
    expect(String(history[0].byId)).toBe(String(vendor._id));

    const audit = await AuditLog.find({ action: 'application.submitted' });
    expect(audit).toHaveLength(1);
    expect(audit[0].details).toEqual({ from: 'draft', documents: 5 });
    expect(audit[0].targetId).toBe(String(application._id));

    const mail = emailsTo(vendor.email, APPLICATION_SUBMITTED_SUBJECT);
    expect(mail).toHaveLength(1);
    expect(mail[0].text).toContain('Hello Vee');
  });

  it('refuses an incomplete application, lists what is missing and changes nothing', async () => {
    await fillApplication(tokens, { skip: ['cv', 'bank'] });
    const res = await submit();
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('APPLICATION_INCOMPLETE');

    const found = res.body.error.problems.map((problem) => `${problem.code}:${problem.field}`).sort();
    expect(found).toEqual([
      'MISSING:accountName',
      'MISSING:accountNumber',
      'MISSING:bankName',
      'MISSING_DOCUMENT:cv',
    ]);

    const application = await stored();
    expect(application.status).toBe('draft');
    expect(application.toObject().history).toHaveLength(0);
    expect(await AuditLog.countDocuments({ action: 'application.submitted' })).toBe(0);
    expect(emailsTo(vendor.email, APPLICATION_SUBMITTED_SUBJECT)).toHaveLength(0);
  });

  it('checks again at submit time, so an ID that has expired meanwhile is refused', async () => {
    await fillApplication(tokens);
    await Application.updateOne(
      { vendorId: vendor._id },
      { $set: { 'personal.idExpiry': new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) } }
    );
    const res = await submit();
    expect(res.status).toBe(422);
    expect(res.body.error.problems.map((problem) => problem.code)).toEqual(['ID_EXPIRED']);
    expect((await stored()).status).toBe('draft');
  });

  it('locks the application once it is submitted', async () => {
    await fillApplication(tokens);
    await submit();
    const document = await VendorDocument.findOne();

    const attempts = [
      await call(tokens, 'post', '/vendor/application/bank', { bankName: 'Changed' }),
      await upload(tokens, 'cv', fake.pdf(9)),
      await call(tokens, 'post', `/vendor/application/documents/${document._id}/remove`, {}),
      await submit(),
    ];
    for (const res of attempts) {
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('NOT_EDITABLE');
    }
    expect(await VendorDocument.countDocuments()).toBe(5);
    expect((await stored()).toObject().history).toHaveLength(1);
    expect(await AuditLog.countDocuments({ action: 'application.submitted' })).toBe(1);
  });

  it('lets an application with changes requested be submitted again, adding to the history', async () => {
    await fillApplication(tokens);
    await submit();
    await Application.updateOne({ vendorId: vendor._id }, { $set: { status: 'changes_requested' } });

    const second = await submit();
    expect(second.status).toBe(200);

    const history = (await stored()).toObject().history;
    expect(history.map((entry) => `${entry.from}>${entry.to}`)).toEqual([
      'draft>awaiting_assignment',
      'changes_requested>awaiting_assignment',
    ]);
    expect(await AuditLog.countDocuments({ action: 'application.submitted' })).toBe(2);
  });

  it('leaves the draft untouched when the audit record cannot be written', async () => {
    await fillApplication(tokens);
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await submit();
    expect(res.status).toBe(500);

    const application = await stored();
    expect(application.status).toBe('draft');
    expect(application.submittedAt).toBeUndefined();
    expect(application.toObject().history).toHaveLength(0);
    expect(emailsTo(vendor.email, APPLICATION_SUBMITTED_SUBJECT)).toHaveLength(0);
  });

  it('lets only one of two simultaneous submits through', async () => {
    await fillApplication(tokens);
    const results = await Promise.all([submit(), submit()]);

    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    expect((await stored()).toObject().history).toHaveLength(1);
    expect(await AuditLog.countDocuments({ action: 'application.submitted' })).toBe(1);
    expect(emailsTo(vendor.email, APPLICATION_SUBMITTED_SUBJECT)).toHaveLength(1);
  });

  it('still succeeds when the receipt email cannot be sent, and logs it', async () => {
    await fillApplication(tokens);
    vi.spyOn(getEmailProvider(), 'send').mockRejectedValueOnce(new Error('mail down'));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await submit();
    expect(res.status).toBe(200);
    expect((await stored()).status).toBe('awaiting_assignment');
    expect(errors).toHaveBeenCalled();
  });

  it('is for signed-in vendors with an application, and needs the security token', async () => {
    const lonely = await sessionFor(await makeUser('vendor'));
    const none = await submit(lonely);
    expect(none.status).toBe(404);
    expect(none.body.error.code).toBe('NO_APPLICATION');

    expect((await submit({ ...tokens, access: 'garbage', refresh: 'garbage' })).status).toBe(401);
    const customer = await sessionFor(await makeUser('customer'), 'storefront');
    expect((await submit(customer)).status).toBe(403);

    await fillApplication(tokens);
    const noToken = await submit(tokens, { csrf: null });
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe('CSRF_TOKEN_INVALID');
    expect((await stored()).status).toBe('draft');
  });

  it('never sends stored values or internals back, in the answer or the email', async () => {
    await fillApplication(tokens);
    const res = await submit();
    const secrets = ['0123456789', 'A01234567', '99 Secret Road', '8031234567', '+2348031234567'];

    const text = JSON.stringify(res.body);
    for (const secret of secrets) expect(text, secret).not.toContain(secret);
    expect(text).not.toMatch(/history|byId|byRole|storageKey|Enc"/);

    const mail = emailsTo(vendor.email, APPLICATION_SUBMITTED_SUBJECT)[0];
    for (const secret of secrets) expect(mail.text, secret).not.toContain(secret);
  });
});