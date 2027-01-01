import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Category } from '../catalog/category.model.js';
import { seedDefaultCategories } from '../catalog/category.seed.js';
import { Store } from '../stores/store.model.js';
import { Application } from './application.model.js';
import { VendorDocument } from './document.model.js';
import { call, makeUser, resetVault, sessionFor } from './application-test-helpers.js';
import { makeAgent, makeReviewer, quickApplication, review, submittedApplication } from './review-test-helpers.js';

let staff;

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  for (const model of [User, Session, Application, VendorDocument, AuditLog, Category, Store, RateLimitCounter]) {
    await model.syncIndexes();
  }
});

beforeEach(async () => {
  await User.deleteMany({});
  await Session.deleteMany({});
  await Application.deleteMany({});
  await Store.deleteMany({});
  await VendorDocument.deleteMany({});
  await RateLimitCounter.deleteMany({});
  await Category.deleteMany({});
  await AuditLog.collection.deleteMany({});
  await resetVault();
  await seedDefaultCategories();
  staff = await makeReviewer('staff', ['vendors.approve', 'applications.view']);
});

afterAll(async () => {
  await resetVault();
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const decide = (id, body) => review(staff.tokens, 'post', `/applications/${id}/decision`, body);
const ownView = (tokens) => call(tokens, 'get', '/vendor/application');

// A really submitted application, moved on as if an agent had already reported.
async function reviewedApplication() {
  const made = await submittedApplication();
  await Application.updateOne({ _id: made.application._id }, { $set: { status: 'report_received' } });
  return made;
}

describe('what the applicant sees of a decision', () => {
  it('shows the message and the outcome after a request for changes, and never who decided', async () => {
    const { tokens, application } = await reviewedApplication();
    const message = 'Please upload a clearer CAC certificate.';
    await decide(application._id, { decision: 'request_changes', message });

    const res = await ownView(tokens);
    const view = res.body.data.application;
    expect(view.status).toBe('changes_requested');
    expect(view.canEdit).toBe(true);
    expect(view.decision).toMatchObject({ outcome: 'changes_requested', message });
    expect(Object.keys(view.decision).sort()).toEqual(['at', 'message', 'outcome']);
    expect(JSON.stringify(res.body)).not.toContain(String(staff.user._id));
  });

  it('removes the old message from the applicant\'s view once the application is sent again', async () => {
    const { tokens, application } = await reviewedApplication();
    await decide(application._id, { decision: 'request_changes', message: 'Fix the bank details.' });

    const sent = await call(tokens, 'post', '/vendor/application/submit', {});
    expect(sent.status).toBe(200);
    expect(sent.body.data.application.status).toBe('awaiting_assignment');
    expect(sent.body.data.application.decision).toBeNull();
    expect((await ownView(tokens)).body.data.application.decision).toBeNull();
  });

  it('shows the reason for a rejection, and none on a new application started afterwards', async () => {
    const { tokens, application } = await reviewedApplication();
    await decide(application._id, { decision: 'reject', message: 'We could not verify your business.' });

    const view = (await ownView(tokens)).body.data.application;
    expect(view).toMatchObject({ status: 'rejected', canEdit: false });
    expect(view.decision).toMatchObject({ outcome: 'rejected', message: 'We could not verify your business.' });

    const again = await call(tokens, 'post', '/vendor/application', {});
    expect(again.status).toBe(201);
    expect(again.body.data.application.status).toBe('draft');
    expect(again.body.data.application.decision).toBeNull();
  });

  it('shows an approval with no message', async () => {
    const { tokens, application } = await reviewedApplication();
    await decide(application._id, { decision: 'approve' });

    const view = (await ownView(tokens)).body.data.application;
    expect(view.status).toBe('approved');
    expect(view.decision).toMatchObject({ outcome: 'approved', message: null });
  });

  it('shows no decision while the status does not match the outcome, however old the message', async () => {
    const owner = await makeUser('vendor');
    const tokens = await sessionFor(owner);
    await quickApplication({
      vendor: owner,
      status: 'assigned',
      lastDecision: {
        outcome: 'rejected',
        message: 'STALE-MESSAGE-TEXT',
        at: new Date(),
        byId: staff.user._id,
      },
    });

    const res = await ownView(tokens);
    expect(res.body.data.application.status).toBe('assigned');
    expect(res.body.data.application.decision).toBeNull();
    expect(JSON.stringify(res.body)).not.toContain('STALE-MESSAGE-TEXT');
  });
});

describe('what others see of a decision', () => {
  it('never shows an agent the decision or its message', async () => {
    const agent = await makeAgent();
    const { application } = await submittedApplication();
    await Application.updateOne(
      { _id: application._id },
      {
        $set: {
          status: 'assigned',
          assignedAgentId: agent._id,
          assignedAt: new Date(),
          lastDecision: {
            outcome: 'changes_requested',
            message: 'AGENT-MUST-NOT-SEE',
            at: new Date(),
            byId: staff.user._id,
          },
        },
      }
    );

    const res = await call(await sessionFor(agent, 'agent'), 'get', `/agent/applications/${application._id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.application.decision).toBeUndefined();
    expect(res.body.data.application.lastDecision).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('AGENT-MUST-NOT-SEE');
  });

  it('shows reviewers the latest decision with who made it, and nothing before there is one', async () => {
    const { application } = await reviewedApplication();
    const message = 'Update your bank details.';

    const before = await review(staff.tokens, 'get', `/applications/${application._id}`);
    expect(before.body.data.application.lastDecision).toBeNull();

    await decide(application._id, { decision: 'request_changes', message });
    const after = await review(staff.tokens, 'get', `/applications/${application._id}`);
    const view = after.body.data.application;
    expect(view.lastDecision).toMatchObject({
      outcome: 'changes_requested',
      message,
      decidedBy: { id: String(staff.user._id), name: 'Vee Ndu' },
    });
    expect(view.decision).toBeUndefined();
  });

  it('keeps showing reviewers the decision after the applicant has sent the application again', async () => {
    const { tokens, application } = await reviewedApplication();
    const message = 'Fix the guarantor details.';
    await decide(application._id, { decision: 'request_changes', message });
    await call(tokens, 'post', '/vendor/application/submit', {});

    const view = (await review(staff.tokens, 'get', `/applications/${application._id}`)).body.data
      .application;
    expect(view.status).toBe('awaiting_assignment');
    expect(view.lastDecision).toMatchObject({ outcome: 'changes_requested', message });
  });
});