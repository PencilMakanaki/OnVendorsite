import mongoose from 'mongoose';
import { Application } from '../vendors/application.model.js';
import { User } from '../users/user.model.js';
import { recordAudit } from '../audit/audit.service.js';
import { SENSITIVE_SELECT } from '../vendors/application.presenter.js';
import { listDocuments } from '../vendors/document.service.js';
import {
  sendApplicationAssignedEmail,
  sendApplicationUnderReviewEmail,
} from './review-notifications.js';
import { toAssignmentSummary, toListItem, toReviewerDetail } from './review.presenter.js';

// Until a report is in (decision 124).
export const ASSIGNABLE_STATUSES = Object.freeze(['awaiting_assignment', 'assigned']);

// Reviewers see an application only once it has been submitted (decision 128).
const submitted = () => ({ submittedAt: { $ne: null } });

// A failed email is logged and never fails the request.
async function safely(label, action) {
  try {
    await action();
  } catch (error) {
    console.error(`${label} failed:`, error.message);
  }
}

async function loadPeople(ids) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (unique.length === 0) return new Map();
  const people = await User.find({ _id: { $in: unique } }).select('firstName lastName');
  return new Map(people.map((person) => [String(person._id), person]));
}

export async function listApplications({ status, page, pageSize }) {
  const filter = submitted();
  if (status) filter.status = status;

  const [total, applications] = await Promise.all([
    Application.countDocuments(filter),
    Application.find(filter)
      .sort({ submittedAt: 1, _id: 1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .select('status submittedAt vendorId assignedAgentId business.businessName'),
  ]);

  const people = await loadPeople(applications.flatMap((item) => [item.vendorId, item.assignedAgentId]));
  return {
    applications: applications.map((item) =>
      toListItem(item, {
        vendor: people.get(String(item.vendorId)),
        agent: item.assignedAgentId ? people.get(String(item.assignedAgentId)) : null,
      })
    ),
    page,
    pageSize,
    total,
  };
}

// Returns null when there is no such submitted application.
export async function getApplicationDetail(applicationId) {
  const application = await Application.findOne({ _id: applicationId, ...submitted() }).select(
    SENSITIVE_SELECT
  );
  if (!application) return null;

  const [vendor, agent, decider, documents] = await Promise.all([
    User.findById(application.vendorId).select('firstName lastName email phone'),
    application.assignedAgentId
      ? User.findById(application.assignedAgentId).select('firstName lastName')
      : null,
    application.lastDecision?.byId
      ? User.findById(application.lastDecision.byId).select('firstName lastName')
      : null,
    listDocuments(application._id),
  ]);
  return toReviewerDetail(application, { vendor, agent, decider, documents });
}

export async function listAgents() {
  const agents = await User.find({ role: 'agent', status: 'active' })
    .sort({ firstName: 1, lastName: 1 })
    .select('firstName lastName');

  const counts = await Application.aggregate([
    { $match: { status: 'assigned', assignedAgentId: { $in: agents.map((agent) => agent._id) } } },
    { $group: { _id: '$assignedAgentId', open: { $sum: 1 } } },
  ]);
  const open = new Map(counts.map((row) => [String(row._id), row.open]));

  return agents.map((agent) => ({
    id: String(agent._id),
    firstName: agent.firstName,
    lastName: agent.lastName,
    openCases: open.get(String(agent._id)) ?? 0,
  }));
}

export async function assignmentSummary(applicationId) {
  const application = await Application.findById(applicationId).select('status assignedAgentId');
  const agent = application.assignedAgentId
    ? await User.findById(application.assignedAgentId).select('firstName lastName')
    : null;
  return toAssignmentSummary(application, agent);
}

// Returns { status: 'ok' | 'not_found' | 'not_assignable' | 'invalid_agent' }.
export async function assignApplication({ reviewer, applicationId, agentId, ip }) {
  const session = await mongoose.startSession();
  let outcome;
  let notify = null;
  try {
    await session.withTransaction(async () => {
      // This function can run again after a conflict, so it starts from a clean slate.
      outcome = { status: 'ok' };
      notify = null;

      const application = await Application.findOne({ _id: applicationId, ...submitted() })
        .select('status live vendorId assignedAgentId')
        .session(session);
      if (!application) {
        outcome = { status: 'not_found' };
        return;
      }
      if (!application.live || !ASSIGNABLE_STATUSES.includes(application.status)) {
        outcome = { status: 'not_assignable' };
        return;
      }

      const agent = await User.findOne({ _id: agentId, role: 'agent', status: 'active' })
        .select('firstName email')
        .session(session);
      if (!agent) {
        outcome = { status: 'invalid_agent' };
        return;
      }

      const firstAssignment = application.status === 'awaiting_assignment';
      const now = new Date();
      const update = {
        $set: {
          status: 'assigned',
          assignedAgentId: agent._id,
          assignedAt: now,
          assignedById: reviewer._id,
          updatedAt: now,
        },
      };
      // A reassignment changes no status, so only the first assignment is a history line.
      if (firstAssignment) {
        update.$push = {
          history: {
            from: application.status,
            to: 'assigned',
            at: now,
            byId: reviewer._id,
            byRole: reviewer.role,
          },
        };
      }

      const changed = await Application.updateOne(
        { _id: application._id, live: true, status: application.status },
        update,
        { session }
      );
      if (changed.matchedCount !== 1) {
        outcome = { status: 'not_assignable' };
        return;
      }

      const details = { agentId: String(agent._id), reassigned: !firstAssignment };
      if (application.assignedAgentId) details.previousAgentId = String(application.assignedAgentId);
      await recordAudit({
        actor: reviewer,
        action: 'application.assigned',
        targetType: 'application',
        targetId: application._id,
        details,
        ip,
        session,
      });

      notify = { agent, vendorId: application.vendorId, firstAssignment };
    });
  } finally {
    await session.endSession();
  }

  if (outcome.status === 'ok' && notify) {
    await safely('Agent assignment email', () =>
      sendApplicationAssignedEmail({ to: notify.agent.email, firstName: notify.agent.firstName })
    );
    if (notify.firstAssignment) {
      await safely('Application under review email', async () => {
        const vendor = await User.findById(notify.vendorId).select('firstName email');
        await sendApplicationUnderReviewEmail({ to: vendor.email, firstName: vendor.firstName });
      });
    }
  }
  return outcome;
}