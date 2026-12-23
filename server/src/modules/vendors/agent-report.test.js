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
import { call, makeUser, resetVault, sessionFor } from './application-test-helpers.js';
import {
  makeAgent,
  makeReviewer,
  quickApplication,
  review,
  submittedApplication,
} from './review-test-helpers.js';

let agent;
let tokens;

const VALID = {
  recommendation: 'request_changes',
  checklist: {
    guarantorsContacted: true,
    documentsReviewed: true,
    businessVisited: false,
    productsInspected: false,
  },
  notes: 'The shop was closed on both visits.',
};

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
  agent = await makeAgent({ firstName: 'Kemi', lastName: 'Ade' });
  tokens = await sessionFor(agent, 'agent');
});

afterAll(async () => {
  await resetVault();
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const report = (id, body, t = tokens, options) =>
  call(t, 'post', `/agent/applications/${id}/report`, body, options);
const assigned = (overrides = {}) =>
  quickApplication({ status: 'assigned', assignedAgentId: agent._id, assignedAt: new Date(), ...overrides });
const stored = (application) => Application.findById(application._id);

describe('sending a report', () => {
  it('records it, moves the case to report received, adds a history line and an audit entry', async () => {
    const application = await assigned();
    const res = await report(application._id, VALID);

    expect(res.status).toBe(200);
    const view = res.body.data.application;
    expect(view.status).toBe('report_received');
    expect(view.reports).toHaveLength(1);
    expect(view.reports[0]).toMatchObject({
      recommendation: 'request_changes',
      checklist: VALID.checklist,
      notes: VALID.notes,
    });

    const found = await stored(application);
    expect(found.status).toBe('report_received');
    expect(found.live).toBe(true);
    expect(found.reports).toHaveLength(1);
    expect(String(found.reports[0].agentId)).toBe(String(agent._id));
    expect(found.reports[0].at).toBeInstanceOf(Date);

    const history = found.toObject().history;
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ from: 'assigned', to: 'report_received', byRole: 'agent' });
    expect(String(history[0].byId)).toBe(String(agent._id));

    const audit = await AuditLog.find({ action: 'application.report_submitted' });
    expect(audit).toHaveLength(1);
    expect(audit[0].actorRole).toBe('agent');
    expect(audit[0].targetId).toBe(String(application._id));
    expect(audit[0].details).toEqual({ recommendation: 'request_changes', hasNotes: true });
  });

  it('accepts "no" answers, and approve with no notes', async () => {
    const application = await assigned();
    const checklist = {
      guarantorsContacted: false,
      documentsReviewed: false,
      businessVisited: false,
      productsInspected: false,
    };
    const res = await report(application._id, { recommendation: 'approve', checklist });
    expect(res.status).toBe(200);
    expect(res.body.data.application.reports[0]).toMatchObject({ checklist, notes: null });

    const found = await stored(application);
    expect(found.reports[0].notes).toBeUndefined();
    const audit = await AuditLog.findOne({ action: 'application.report_submitted' });
    expect(audit.details).toEqual({ recommendation: 'approve', hasNotes: false });
  });

  it('wants notes for request changes and reject, and treats blank notes as missing', async () => {
    for (const recommendation of ['request_changes', 'reject']) {
      const application = await assigned();
      for (const notes of [undefined, '', '   ', null]) {
        const res = await report(application._id, { ...VALID, recommendation, notes });
        expect(res.status, `${recommendation} ${JSON.stringify(notes)}`).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
        expect(res.body.error.fields.notes).toBeDefined();
      }
      const found = await stored(application);
      expect(found.status).toBe('assigned');
      expect(found.reports).toHaveLength(0);
    }
    expect(await AuditLog.countDocuments({ action: 'application.report_submitted' })).toBe(0);
  });

  it('refuses bad bodies and changes nothing', async () => {
    const application = await assigned();
    const bad = [
      {},
      [],
      { ...VALID, recommendation: 'maybe' },
      { ...VALID, recommendation: undefined },
      { ...VALID, checklist: undefined },
      { ...VALID, checklist: { guarantorsContacted: true } },
      { ...VALID, checklist: { ...VALID.checklist, businessVisited: 'yes' } },
      { ...VALID, checklist: { ...VALID.checklist, extra: true } },
      { ...VALID, status: 'approved' },
      { ...VALID, agentId: String(agent._id) },
      { ...VALID, notes: 12345 },
    ];
    for (const body of bad) {
      const res = await report(application._id, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    const found = await stored(application);
    expect(found.status).toBe('assigned');
    expect(found.reports).toHaveLength(0);
    expect(found.toObject().history).toHaveLength(0);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('refuses notes over 2000 characters and accepts exactly 2000', async () => {
    const application = await assigned();
    const tooLong = await report(application._id, { ...VALID, notes: 'x'.repeat(2001) });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.error.fields.notes).toBeDefined();
    expect((await stored(application)).status).toBe('assigned');

    const exact = await report(application._id, { ...VALID, notes: 'x'.repeat(2000) });
    expect(exact.status).toBe(200);
    expect((await stored(application)).reports[0].notes).toHaveLength(2000);
  });

  it('allows only one report per round', async () => {
    const application = await assigned();
    expect((await report(application._id, VALID)).status).toBe(200);

    const second = await report(application._id, { ...VALID, recommendation: 'reject' });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('NOT_REPORTABLE');

    const found = await stored(application);
    expect(found.reports).toHaveLength(1);
    expect(found.reports[0].recommendation).toBe('request_changes');
    expect(await AuditLog.countDocuments({ action: 'application.report_submitted' })).toBe(1);
  });

  it('gives one identical not-found answer for anything that is not this agent\'s assigned case', async () => {
    const other = await makeAgent();
    const cases = [
      await quickApplication({ status: 'assigned', assignedAgentId: other._id, assignedAt: new Date() }),
      await quickApplication({ status: 'awaiting_assignment', assignedAgentId: agent._id }),
      await quickApplication({ status: 'draft', submittedAt: null, assignedAgentId: agent._id }),
      await quickApplication({ status: 'approved', assignedAgentId: agent._id }),
    ];

    const unknown = await report('000000000000000000000000', VALID);
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');

    for (const application of cases) {
      const res = await report(application._id, VALID);
      expect(res.status, application.status).toBe(404);
      expect(res.body).toEqual(unknown.body);
      expect((await stored(application)).reports).toHaveLength(0);
    }
    const badId = await report('not-an-id', VALID);
    expect(badId.status).toBe(404);
    expect(badId.body).toEqual(unknown.body);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('is for agents at the agent portal only, with sign-in and the security token', async () => {
    const application = await assigned();
    const staff = await makeReviewer('staff', ['applications.view', 'applications.assign']);
    const admin = await makeReviewer('admin', ['applications.view', 'applications.assign']);
    const outsiders = [
      staff.tokens,
      admin.tokens,
      await sessionFor(await makeUser('vendor')),
      await sessionFor(await makeUser('customer'), 'storefront'),
    ];
    for (const outsider of outsiders) {
      expect((await report(application._id, VALID, outsider)).status).toBe(403);
    }
    const garbage = { ...tokens, access: 'garbage', refresh: 'garbage' };
    expect((await report(application._id, VALID, garbage)).status).toBe(401);

    const noToken = await report(application._id, VALID, tokens, { csrf: null });
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe('CSRF_TOKEN_INVALID');

    expect((await stored(application)).status).toBe('assigned');
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('changes nothing when the audit record cannot be written', async () => {
    const application = await assigned();
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await report(application._id, VALID);
    expect(res.status).toBe(500);

    const found = await stored(application);
    expect(found.status).toBe('assigned');
    expect(found.reports).toHaveLength(0);
    expect(found.toObject().history).toHaveLength(0);
  });

  it('lets only one of two simultaneous reports through', async () => {
    const application = await assigned();
    const results = await Promise.all([report(application._id, VALID), report(application._id, VALID)]);

    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    const found = await stored(application);
    expect(found.reports).toHaveLength(1);
    expect(found.toObject().history).toHaveLength(1);
    expect(await AuditLog.countDocuments({ action: 'application.report_submitted' })).toBe(1);
  });

  it('keeps the notes away from the applicant and out of the audit log', async () => {
    const { tokens: vendorTokens, application } = await submittedApplication();
    await Application.updateOne(
      { _id: application._id },
      { $set: { status: 'assigned', assignedAgentId: agent._id, assignedAt: new Date() } }
    );
    const note = 'PRIVATE-NOTE-TEXT the owner looks nervous';

    expect((await report(application._id, { ...VALID, notes: note })).status).toBe(200);

    const own = await call(vendorTokens, 'get', '/vendor/application');
    const history = await call(vendorTokens, 'get', '/vendor/application/history');
    expect(own.body.data.application.status).toBe('report_received');
    for (const body of [own.body, history.body]) {
      const text = JSON.stringify(body);
      expect(text).not.toContain('PRIVATE-NOTE-TEXT');
      expect(text).not.toMatch(/recommendation|checklist/);
    }
    for (const entry of await AuditLog.find()) {
      expect(JSON.stringify(entry.toObject())).not.toContain('PRIVATE-NOTE-TEXT');
    }
  });

  it('lets reviewers read every report, and refuses everyone else', async () => {
    const application = await assigned();
    await report(application._id, VALID);

    const reviewer = await makeReviewer('staff', ['applications.view']);
    const res = await review(reviewer.tokens, 'get', `/applications/${application._id}/reports`);
    expect(res.status).toBe(200);
    expect(res.body.data.reports).toHaveLength(1);
    expect(res.body.data.reports[0]).toMatchObject({
      agent: { id: String(agent._id), name: 'Kemi Ade' },
      recommendation: 'request_changes',
      checklist: VALID.checklist,
      notes: VALID.notes,
    });
    expect(res.body.data.reports[0].at).toBeDefined();

    const without = [
      await makeReviewer('staff', []),
      await makeReviewer('admin', []),
      { tokens },
      { tokens: await sessionFor(await makeUser('vendor')) },
    ];
    for (const person of without) {
      expect((await review(person.tokens, 'get', `/applications/${application._id}/reports`)).status).toBe(403);
    }

    const draft = await quickApplication({ status: 'draft', submittedAt: null });
    for (const id of [String(draft._id), '000000000000000000000000', 'not-an-id']) {
      expect((await review(reviewer.tokens, 'get', `/applications/${id}/reports`)).status).toBe(404);
    }
  });

  it('keeps earlier reports when a later round adds another, and shows an agent only their own', async () => {
    const application = await assigned();
    await report(application._id, VALID);

    // A later round: the case goes back to a (different) agent, as after a request for changes.
    const second = await makeAgent({ firstName: 'Tunde', lastName: 'Bello' });
    const secondTokens = await sessionFor(second, 'agent');
    await Application.updateOne(
      { _id: application._id },
      { $set: { status: 'assigned', assignedAgentId: second._id } }
    );
    const later = await report(
      application._id,
      { recommendation: 'approve', checklist: { ...VALID.checklist, businessVisited: true } },
      secondTokens
    );
    expect(later.status).toBe(200);
    expect(later.body.data.application.reports).toHaveLength(1);
    expect(later.body.data.application.reports[0].recommendation).toBe('approve');

    expect((await stored(application)).reports).toHaveLength(2);
    expect((await call(tokens, 'get', `/agent/applications/${application._id}`)).status).toBe(404);

    const reviewer = await makeReviewer('staff', ['applications.view']);
    const res = await review(reviewer.tokens, 'get', `/applications/${application._id}/reports`);
    expect(res.body.data.reports.map((item) => `${item.agent.name}:${item.recommendation}`)).toEqual([
      'Kemi Ade:request_changes',
      'Tunde Bello:approve',
    ]);
  });

  it('is limited per address', async () => {
    const limited = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, applicationSave: { windowSeconds: 3600, max: 2 } },
    });
    const application = await assigned();
    const send = () => report(application._id, {}, tokens, { application: limited });

    expect((await send()).status).toBe(400);
    expect((await send()).status).toBe(400);
    const blocked = await send();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});