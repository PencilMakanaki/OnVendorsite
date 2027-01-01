import mongoose from 'mongoose';
import { Application } from '../vendors/application.model.js';
import { isLiveStatus } from '../vendors/application.constants.js';
import { User } from '../users/user.model.js';
import { recordAudit } from '../audit/audit.service.js';
import { createStoreForApplication } from '../stores/store.service.js';
import { sendApplicationDecisionEmail } from './decision-notifications.js';

const OUTCOMES = Object.freeze({
  approve: { to: 'approved', action: 'application.approved' },
  request_changes: { to: 'changes_requested', action: 'application.changes_requested' },
  reject: { to: 'rejected', action: 'application.rejected' },
});

// After a report any decision is allowed. Before one, only an early rejection (decision 134).
function isDecidable(status, decision) {
  if (status === 'report_received') return true;
  return status === 'awaiting_assignment' && decision === 'reject';
}

// A failed email is logged and never fails the request.
async function safely(label, action) {
  try {
    await action();
  } catch (error) {
    console.error(`${label} failed:`, error.message);
  }
}

// Returns { status: 'ok', application: { id, status } } or { status: 'not_found' | 'not_decidable' }.
export async function decideApplication({ reviewer, applicationId, data, ip }) {
  const target = OUTCOMES[data.decision];
  const session = await mongoose.startSession();
  let outcome;
  let vendorId = null;
  try {
    await session.withTransaction(async () => {
      // This function can run again after a conflict, so it starts from a clean slate.
      outcome = { status: 'ok' };
      vendorId = null;

      const application = await Application.findOne({
        _id: applicationId,
        submittedAt: { $ne: null },
      })
        .select('status live vendorId business.businessName business.categorySlug')
        .session(session);
      if (!application) {
        outcome = { status: 'not_found' };
        return;
      }
      if (!application.live || !isDecidable(application.status, data.decision)) {
        outcome = { status: 'not_decidable' };
        return;
      }

      const now = new Date();
      const lastDecision = { outcome: target.to, at: now, byId: reviewer._id };
      if (data.message) lastDecision.message = data.message;

      const changed = await Application.updateOne(
        { _id: application._id, live: true, status: application.status },
        {
          $set: { status: target.to, live: isLiveStatus(target.to), lastDecision, updatedAt: now },
          $push: {
            history: {
              from: application.status,
              to: target.to,
              at: now,
              byId: reviewer._id,
              byRole: reviewer.role,
            },
          },
        },
        { session }
      );
      if (changed.matchedCount !== 1) {
        outcome = { status: 'not_decidable' };
        return;
      }

      // The message is never copied into the audit log (decision 134).
      await recordAudit({
        actor: reviewer,
        action: target.action,
        targetType: 'application',
        targetId: application._id,
        details: { from: application.status, hasMessage: Boolean(data.message) },
        ip,
        session,
      });

      // The store appears together with the approval, or neither happens (decision 154).
      if (target.to === 'approved') {
        await createStoreForApplication({ application, actor: reviewer, ip, session });
      }

      vendorId = application.vendorId;
      outcome = { status: 'ok', application: { id: String(application._id), status: target.to } };
    });
  } finally {
    await session.endSession();
  }

  if (outcome.status === 'ok') {
    await safely('Application decision email', async () => {
      const vendor = await User.findById(vendorId).select('firstName email');
      await sendApplicationDecisionEmail({
        to: vendor.email,
        firstName: vendor.firstName,
        decision: data.decision,
        message: data.message,
      });
    });
  }
  return outcome;
}