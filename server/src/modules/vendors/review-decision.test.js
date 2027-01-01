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
import {
  APPLICATION_APPROVED_SUBJECT,
  APPLICATION_CHANGES_SUBJECT,
  APPLICATION_REJECTED_SUBJECT,
} from '../review/decision-notifications.js';
import { Store } from '../stores/store.model.js';
import { Application } from './application.model.js';
import { VendorDocument } from './document.model.js';
import { call, makeUser, resetVault, sessionFor } from './application-test-helpers.js';
import { BANK } from './application-fixtures.js';
import { makeAgent, makeReviewer, quickApplication, review, submittedApplication } from './review-test-helpers.js';

let staff;

const DECISION_ACTIONS = ['application.approved', 'application.changes_requested', 'application.rejected'];

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  for (const model of [User, Session, Application, VendorDocument, AuditLog, Category, Store, RateLimitCounter]) {
    await model.syncIndexes();
  }
});

beforeEach(async () => {
  vi.restoreAllMocks();
  await User.deleteMany({});
  await Session.deleteMany({});
  await Application.deleteMany({});
  await Store.deleteMany({});
  await VendorDocument.deleteMany({});
  await RateLimitCounter.deleteMany({});
  await Category.deleteMany({});
  await AuditLog.collection.deleteMany({});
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

const decide = (id, body, t = staff.tokens, options) =>
  review(t, 'post', `/applications/${id}/decision`, body, options);
const reported = (overrides = {}) => quickApplication({ status: 'report_received', ...overrides });
const emailsTo = (to, subject) =>
  getEmailProvider().sent.filter((message) => message.to === to && message.subject === subject);
const decisionAudits = () => AuditLog.find({ action: { $in: DECISION_ACTIONS } });

// A really submitted application, moved on as if an agent had already reported.
async function reviewedApplication() {
  const made = await submittedApplication();
  await Application.updateOne({ _id: made.application._id }, { $set: { status: 'report_received' } });
  getEmailProvider().clear();
  return made;
}

describe('approving', () => {
  it('approves a reviewed application, recording who, when, the history and the audit entry', async () => {
    const { vendor, tokens: vendorTokens, application } = await reviewedApplication();

    const res = await decide(application._id, { decision: 'approve' });
    expect(res.status).toBe(200);
    expect(res.body.data.application).toEqual({ id: String(application._id), status: 'approved' });

    const found = await Application.findById(application._id);
    expect(found.status).toBe('approved');
    expect(found.live).toBe(true);
    expect(found.lastDecision.outcome).toBe('approved');
    expect(found.lastDecision.message).toBeUndefined();
    expect(String(found.lastDecision.byId)).toBe(String(staff.user._id));
    expect(found.lastDecision.at).toBeInstanceOf(Date);

    const history = found.toObject().history;
    expect(history).toHaveLength(2);
    expect(history[1]).toMatchObject({ from: 'report_received', to: 'approved', byRole: 'staff' });
    expect(String(history[1].byId)).toBe(String(staff.user._id));

    const audit = await AuditLog.find({ action: 'application.approved' });
    expect(audit).toHaveLength(1);
    expect(audit[0].actorRole).toBe('staff');
    expect(audit[0].targetId).toBe(String(application._id));
    expect(audit[0].details).toEqual({ from: 'report_received', hasMessage: false });

    const mail = emailsTo(vendor.email, APPLICATION_APPROVED_SUBJECT);
    expect(mail).toHaveLength(1);
    expect(mail[0].text).toContain('Hello Vee');
    expect(mail[0].text).toContain('You can now log in to the vendor portal and set up your store.');

    const again = await call(vendorTokens, 'post', '/vendor/application', {});
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_APPROVED');
  });
});

describe('asking for changes and rejecting', () => {
  it('asks for changes with a message that is saved and emailed but never audited', async () => {
    const { vendor, application } = await reviewedApplication();
    const message = 'Please upload a clearer photograph of your CAC certificate.';

    const res = await decide(application._id, { decision: 'request_changes', message });
    expect(res.status).toBe(200);
    expect(res.body.data.application.status).toBe('changes_requested');

    const found = await Application.findById(application._id);
    expect(found.live).toBe(true);
    expect(found.lastDecision).toMatchObject({ outcome: 'changes_requested', message });

    const audit = await AuditLog.find({ action: 'application.changes_requested' });
    expect(audit).toHaveLength(1);
    expect(audit[0].details).toEqual({ from: 'report_received', hasMessage: true });
    expect(JSON.stringify(audit[0].toObject())).not.toContain('CAC certificate');

    const mail = emailsTo(vendor.email, APPLICATION_CHANGES_SUBJECT);
    expect(mail).toHaveLength(1);
    expect(mail[0].text).toContain(message);
  });

  it('rejects, clears the live flag, emails the message and lets the vendor start again', async () => {
    const { vendor, tokens: vendorTokens, application } = await reviewedApplication();
    const message = 'We could not verify your business.';

    const res = await decide(application._id, { decision: 'reject', message });
    expect(res.status).toBe(200);
    expect(res.body.data.application.status).toBe('rejected');

    const found = await Application.findById(application._id);
    expect(found.status).toBe('rejected');
    expect(found.live).toBe(false);
    expect(found.lastDecision).toMatchObject({ outcome: 'rejected', message });
    expect(emailsTo(vendor.email, APPLICATION_REJECTED_SUBJECT)[0].text).toContain(message);

    const again = await call(vendorTokens, 'post', '/vendor/application', {});
    expect(again.status).toBe(201);
    expect(again.body.data.application.startedAfterEarlierApplication).toBe(true);
  });

  it('lets an obvious fake be rejected before any agent visit, but nothing else', async () => {
    const fake = await quickApplication({ status: 'awaiting_assignment' });
    const res = await decide(fake._id, { decision: 'reject', message: 'This looks like a fake application.' });
    expect(res.status).toBe(200);

    const found = await Application.findById(fake._id);
    expect(found.status).toBe('rejected');
    expect(found.live).toBe(false);
    expect(found.toObject().history[0]).toMatchObject({ from: 'awaiting_assignment', to: 'rejected' });

    for (const body of [{ decision: 'approve' }, { decision: 'request_changes', message: 'Fix it.' }]) {
      const waiting = await quickApplication({ status: 'awaiting_assignment' });
      const refused = await decide(waiting._id, body);
      expect(refused.status, body.decision).toBe(409);
      expect(refused.body.error.code).toBe('NOT_DECIDABLE');
      expect((await Application.findById(waiting._id)).status).toBe('awaiting_assignment');
    }
  });

  it('lets the applicant edit and send it again after changes were requested', async () => {
    const { tokens: vendorTokens, application } = await reviewedApplication();
    expect(
      (await decide(application._id, { decision: 'request_changes', message: 'Update your bank details.' })).status
    ).toBe(200);

    const saved = await call(vendorTokens, 'post', '/vendor/application/bank', {
      ...BANK,
      bankName: 'Changed Bank',
    });
    expect(saved.status).toBe(200);
    const sent = await call(vendorTokens, 'post', '/vendor/application/submit', {});
    expect(sent.status).toBe(200);

    const found = await Application.findById(application._id);
    expect(found.status).toBe('awaiting_assignment');
    expect(found.toObject().history.map((entry) => `${entry.from}>${entry.to}`)).toEqual([
      'draft>awaiting_assignment',
      'report_received>changes_requested',
      'changes_requested>awaiting_assignment',
    ]);
  });
});

describe('what cannot be decided, and how a request is checked', () => {
  it('refuses every state that is not waiting for a decision, and changes nothing', async () => {
    for (const status of ['assigned', 'changes_requested', 'approved', 'rejected', 'withdrawn']) {
      const application = await quickApplication({ status });
      for (const body of [{ decision: 'approve' }, { decision: 'reject', message: 'No.' }]) {
        const res = await decide(application._id, body);
        expect(res.status, `${status} ${body.decision}`).toBe(409);
        expect(res.body.error.code).toBe('NOT_DECIDABLE');
      }
      expect((await Application.findById(application._id)).status).toBe(status);
    }
    expect(await decisionAudits()).toHaveLength(0);
    expect(getEmailProvider().sent).toHaveLength(0);
  });

  it('wants a message for request changes and reject, refuses one for approve, and allows 1000 characters', async () => {
    const application = await reported();
    const cases = [
      { decision: 'approve', message: 'Well done' },
      { decision: 'request_changes' },
      { decision: 'reject' },
      { decision: 'reject', message: '   ' },
      { decision: 'request_changes', message: null },
      { decision: 'reject', message: 'x'.repeat(1001) },
    ];
    for (const body of cases) {
      const res = await decide(application._id, body);
      expect(res.status, JSON.stringify(body).slice(0, 60)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(res.body.error.fields.message).toBeDefined();
    }
    expect((await Application.findById(application._id)).status).toBe('report_received');

    const exact = await decide(application._id, { decision: 'reject', message: 'x'.repeat(1000) });
    expect(exact.status).toBe(200);
  });

  it('refuses bad bodies and changes nothing', async () => {
    const application = await reported();
    const bad = [
      {},
      [],
      { decision: 'maybe' },
      { decision: 1 },
      { decision: 'approve', status: 'approved' },
      { decision: 'approve', vendorId: 'x' },
    ];
    for (const body of bad) {
      const res = await decide(application._id, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect((await Application.findById(application._id)).status).toBe('report_received');
    expect(await decisionAudits()).toHaveLength(0);
  });

  it('answers not found for a never-submitted, unknown or badly formed application', async () => {
    const draft = await quickApplication({ status: 'draft', submittedAt: null });
    for (const id of [String(draft._id), '000000000000000000000000', 'not-an-id']) {
      const res = await decide(id, { decision: 'approve' });
      expect(res.status, id).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
  });
});

describe('who may decide, and what happens when something fails', () => {
  it('needs vendors.approve, with no admin bypass, and refuses everyone else', async () => {
    const application = await reported();
    const lacking = [
      await makeReviewer('staff', ['applications.view', 'applications.assign', 'applications.reveal']),
      await makeReviewer('admin', ['applications.view', 'applications.assign']),
      { tokens: await sessionFor(await makeAgent(), 'agent') },
      { tokens: await sessionFor(await makeUser('vendor')) },
      { tokens: await sessionFor(await makeUser('customer'), 'storefront') },
    ];
    for (const person of lacking) {
      expect((await decide(application._id, { decision: 'approve' }, person.tokens)).status).toBe(403);
    }
    const garbage = { ...staff.tokens, access: 'garbage', refresh: 'garbage' };
    expect((await decide(application._id, { decision: 'approve' }, garbage)).status).toBe(401);

    const noToken = await decide(application._id, { decision: 'approve' }, staff.tokens, { csrf: null });
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe('CSRF_TOKEN_INVALID');

    expect((await Application.findById(application._id)).status).toBe('report_received');
    expect(await decisionAudits()).toHaveLength(0);

    const admin = await makeReviewer('admin', ['vendors.approve']);
    expect((await decide(application._id, { decision: 'approve' }, admin.tokens)).status).toBe(200);
  });

  it('changes nothing and sends nothing when the audit record cannot be written', async () => {
    const application = await reported();
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await decide(application._id, { decision: 'approve' });
    expect(res.status).toBe(500);

    const found = await Application.findById(application._id);
    expect(found.status).toBe('report_received');
    expect(found.lastDecision).toBeUndefined();
    expect(found.toObject().history).toHaveLength(0);
    expect(getEmailProvider().sent).toHaveLength(0);
  });

  it('lets only one of two simultaneous decisions through', async () => {
    const application = await reported();
    const results = await Promise.all([
      decide(application._id, { decision: 'approve' }),
      decide(application._id, { decision: 'reject', message: 'No.' }),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    const found = await Application.findById(application._id);
    expect(['approved', 'rejected']).toContain(found.status);
    expect(found.toObject().history).toHaveLength(1);
    expect(await decisionAudits()).toHaveLength(1);
    expect(getEmailProvider().sent).toHaveLength(1);
  });

  it('still decides when the email cannot be sent, and logs it', async () => {
    const application = await reported();
    vi.spyOn(getEmailProvider(), 'send').mockRejectedValueOnce(new Error('mail down'));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await decide(application._id, { decision: 'approve' });
    expect(res.status).toBe(200);
    expect((await Application.findById(application._id)).status).toBe('approved');
    expect(errors).toHaveBeenCalled();
  });
});