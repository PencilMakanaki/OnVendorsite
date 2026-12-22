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
import { APPLICATION_ASSIGNED_SUBJECT, APPLICATION_UNDER_REVIEW_SUBJECT } from '../review/review-notifications.js';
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

let assigner;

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
  assigner = await makeReviewer('staff', ['applications.assign']);
});

afterAll(async () => {
  await resetVault();
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const assign = (tokens, applicationId, agentId, options) =>
  review(tokens, 'post', `/applications/${applicationId}/assign`, { agentId: String(agentId) }, options);
const emailsTo = (to, subject) =>
  getEmailProvider().sent.filter((message) => message.to === to && message.subject === subject);

describe('the list of agents', () => {
  it('lists only active agents, with their open cases and no contact details', async () => {
    const kemi = await makeAgent({ firstName: 'Kemi', lastName: 'Ade' });
    const tunde = await makeAgent({ firstName: 'Tunde', lastName: 'Bello' });
    await makeAgent({ firstName: 'Pending', status: 'pending_verification' });
    await makeUser('staff', { permissions: [] });
    await quickApplication({ status: 'assigned', assignedAgentId: tunde._id });
    await quickApplication({ status: 'awaiting_assignment' });

    const res = await review(assigner.tokens, 'get', '/agents');
    expect(res.status).toBe(200);
    expect(res.body.data.agents).toEqual([
      { id: String(kemi._id), firstName: 'Kemi', lastName: 'Ade', openCases: 0 },
      { id: String(tunde._id), firstName: 'Tunde', lastName: 'Bello', openCases: 1 },
    ]);
  });

  it('needs the permission to assign', async () => {
    const viewer = await makeReviewer('staff', ['applications.view']);
    expect((await review(viewer.tokens, 'get', '/agents')).status).toBe(403);
  });
});

describe('assigning an agent', () => {
  it('assigns from awaiting assignment, recording the history, the audit entry and both emails', async () => {
    const { vendor, application } = await submittedApplication();
    const agent = await makeAgent({ firstName: 'Kemi' });
    getEmailProvider().clear();

    const res = await assign(assigner.tokens, application._id, agent._id);
    expect(res.status).toBe(200);
    expect(res.body.data.application).toEqual({
      id: String(application._id),
      status: 'assigned',
      assignedAgent: { id: String(agent._id), name: 'Kemi Ndu' },
    });

    const stored = await Application.findById(application._id);
    expect(stored.status).toBe('assigned');
    expect(stored.live).toBe(true);
    expect(String(stored.assignedAgentId)).toBe(String(agent._id));
    expect(String(stored.assignedById)).toBe(String(assigner.user._id));
    expect(stored.assignedAt).toBeInstanceOf(Date);

    const history = stored.toObject().history;
    expect(history).toHaveLength(2);
    expect(history[1]).toMatchObject({ from: 'awaiting_assignment', to: 'assigned', byRole: 'staff' });

    const audit = await AuditLog.find({ action: 'application.assigned' });
    expect(audit).toHaveLength(1);
    expect(audit[0].actorRole).toBe('staff');
    expect(audit[0].details).toEqual({ agentId: String(agent._id), reassigned: false });

    expect(emailsTo(agent.email, APPLICATION_ASSIGNED_SUBJECT)).toHaveLength(1);
    expect(emailsTo(vendor.email, APPLICATION_UNDER_REVIEW_SUBJECT)).toHaveLength(1);
  });

  it('sends emails that name no one and repeat nothing from the application', async () => {
    const { vendor, application } = await submittedApplication();
    const agent = await makeAgent({ firstName: 'Kemi' });
    getEmailProvider().clear();
    await assign(assigner.tokens, application._id, agent._id);

    const toAgent = emailsTo(agent.email, APPLICATION_ASSIGNED_SUBJECT)[0].text;
    const toVendor = emailsTo(vendor.email, APPLICATION_UNDER_REVIEW_SUBJECT)[0].text;
    expect(toAgent).toContain('Hello Kemi');
    expect(toVendor).toContain('Hello Vee');
    for (const text of [toAgent, toVendor]) expect(text).not.toContain(String(application._id));
    for (const secret of ['Vee Stores', 'Ndu', 'Ada Obi', '0123456789']) expect(toAgent).not.toContain(secret);
    expect(toVendor).not.toContain('Kemi');
  });

  it('reassigns while still assigned, without a new history line or a second email to the vendor', async () => {
    const { vendor, application } = await submittedApplication();
    const first = await makeAgent({ firstName: 'Kemi' });
    const second = await makeAgent({ firstName: 'Tunde' });
    await assign(assigner.tokens, application._id, first._id);

    const res = await assign(assigner.tokens, application._id, second._id);
    expect(res.status).toBe(200);
    expect(res.body.data.application.assignedAgent.id).toBe(String(second._id));

    const stored = await Application.findById(application._id);
    expect(String(stored.assignedAgentId)).toBe(String(second._id));
    expect(stored.toObject().history).toHaveLength(2);

    const audit = await AuditLog.find({ action: 'application.assigned' }).sort({ at: 1 });
    expect(audit).toHaveLength(2);
    expect(audit[1].details).toEqual({
      agentId: String(second._id),
      reassigned: true,
      previousAgentId: String(first._id),
    });

    expect(emailsTo(vendor.email, APPLICATION_UNDER_REVIEW_SUBJECT)).toHaveLength(1);
    expect(emailsTo(first.email, APPLICATION_ASSIGNED_SUBJECT)).toHaveLength(1);
    expect(emailsTo(second.email, APPLICATION_ASSIGNED_SUBJECT)).toHaveLength(1);
  });

  it('refuses every other status, and changes nothing', async () => {
    const agent = await makeAgent();
    for (const status of ['report_received', 'approved', 'rejected', 'withdrawn', 'changes_requested']) {
      const application = await quickApplication({ status });
      const res = await assign(assigner.tokens, application._id, agent._id);
      expect(res.status, status).toBe(409);
      expect(res.body.error.code).toBe('NOT_ASSIGNABLE');
      expect((await Application.findById(application._id)).status).toBe(status);
    }
    expect(await AuditLog.countDocuments({ action: 'application.assigned' })).toBe(0);
  });

  it('refuses anyone who is not an active agent', async () => {
    const application = await quickApplication();
    const notAgents = [
      (await makeUser('staff', { permissions: [] }))._id,
      (await makeAgent({ status: 'pending_verification' }))._id,
      new mongoose.Types.ObjectId(),
    ];
    for (const id of notAgents) {
      const res = await assign(assigner.tokens, application._id, id);
      expect(res.status, String(id)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(res.body.error.fields.agentId).toBeDefined();
    }
    const stored = await Application.findById(application._id);
    expect(stored.status).toBe('awaiting_assignment');
    expect(stored.assignedAgentId).toBeUndefined();
  });

  it('refuses a missing, badly formed or extra field', async () => {
    const application = await quickApplication();
    const agent = await makeAgent();
    const bodies = [{}, { agentId: 'not-an-id' }, { agentId: 123 }, { agentId: String(agent._id), role: 'admin' }, []];
    for (const body of bodies) {
      const res = await review(assigner.tokens, 'post', `/applications/${application._id}/assign`, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect((await Application.findById(application._id)).status).toBe('awaiting_assignment');
  });

  it('answers not found for an unknown, never-submitted or badly formed application', async () => {
    const agent = await makeAgent();
    const draft = await quickApplication({ status: 'draft', submittedAt: null });
    for (const id of [String(draft._id), '000000000000000000000000', 'not-an-id']) {
      const res = await assign(assigner.tokens, id, agent._id);
      expect(res.status, id).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
  });

  it('needs the permission, the right kind of person, a session and the security token', async () => {
    const application = await quickApplication();
    const agent = await makeAgent();
    const viewer = await makeReviewer('staff', ['applications.view']);
    const outsiders = [
      viewer.tokens,
      await sessionFor(await makeUser('vendor')),
      await sessionFor(await makeAgent(), 'agent'),
    ];
    for (const tokens of outsiders) {
      expect((await assign(tokens, application._id, agent._id)).status).toBe(403);
    }
    const garbage = { ...assigner.tokens, access: 'garbage', refresh: 'garbage' };
    expect((await assign(garbage, application._id, agent._id)).status).toBe(401);

    const noToken = await assign(assigner.tokens, application._id, agent._id, { csrf: null });
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe('CSRF_TOKEN_INVALID');

    const stored = await Application.findById(application._id);
    expect(stored.status).toBe('awaiting_assignment');
    expect(await AuditLog.countDocuments({ action: 'application.assigned' })).toBe(0);
  });

  it('changes nothing and sends nothing when the audit record cannot be written', async () => {
    const application = await quickApplication();
    const agent = await makeAgent();
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await assign(assigner.tokens, application._id, agent._id);
    expect(res.status).toBe(500);

    const stored = await Application.findById(application._id);
    expect(stored.status).toBe('awaiting_assignment');
    expect(stored.assignedAgentId).toBeUndefined();
    expect(stored.toObject().history).toHaveLength(0);
    expect(getEmailProvider().sent).toHaveLength(0);
  });

  it('lets two simultaneous assignments both succeed, with one history line and one vendor email', async () => {
    const { vendor, application } = await submittedApplication();
    const first = await makeAgent({ firstName: 'Kemi' });
    const second = await makeAgent({ firstName: 'Tunde' });
    getEmailProvider().clear();

    const results = await Promise.all([
      assign(assigner.tokens, application._id, first._id),
      assign(assigner.tokens, application._id, second._id),
    ]);
    expect(results.map((result) => result.status)).toEqual([200, 200]);

    const stored = await Application.findById(application._id);
    expect(stored.status).toBe('assigned');
    expect([String(first._id), String(second._id)]).toContain(String(stored.assignedAgentId));
    expect(stored.toObject().history).toHaveLength(2);
    expect(await AuditLog.countDocuments({ action: 'application.assigned' })).toBe(2);
    expect(emailsTo(vendor.email, APPLICATION_UNDER_REVIEW_SUBJECT)).toHaveLength(1);
  });

  it('shows the applicant only that the status changed, never who the agent is', async () => {
    const { tokens, application } = await submittedApplication();
    const agent = await makeAgent({ firstName: 'Kemi' });
    await assign(assigner.tokens, application._id, agent._id);

    const own = await call(tokens, 'get', '/vendor/application');
    expect(own.body.data.application).toMatchObject({ status: 'assigned', canEdit: false });
    const history = await call(tokens, 'get', '/vendor/application/history');

    for (const body of [own.body, history.body]) {
      const text = JSON.stringify(body);
      expect(text).not.toContain(String(agent._id));
      expect(text).not.toContain('Kemi');
    }
  });

  it('lets an admin who holds the permission assign', async () => {
    const admin = await makeReviewer('admin', ['applications.assign']);
    const application = await quickApplication();
    const agent = await makeAgent();

    const res = await assign(admin.tokens, application._id, agent._id);
    expect(res.status).toBe(200);
    expect(res.body.data.application.status).toBe('assigned');
  });
});