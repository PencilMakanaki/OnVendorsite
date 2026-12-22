import mongoose from 'mongoose';
import { Application } from './application.model.js';
import { VendorDocument } from './document.model.js';
import { User } from '../users/user.model.js';
import { recordAudit } from '../audit/audit.service.js';
import { runChecks } from './application.checks.js';
import { EDITABLE_STATUSES } from './application.constants.js';
import { SENSITIVE_SELECT } from './application.presenter.js';
import {
  sendApplicationSubmittedEmail,
  sendApplicationWithdrawnEmail,
} from './vendor-notifications.js';

// Until an agent is assigned (decision 120).
export const WITHDRAWABLE_STATUSES = Object.freeze(['draft', 'changes_requested', 'awaiting_assignment']);

// A failed email is logged and never fails the request.
async function safely(label, action) {
  try {
    await action();
  } catch (error) {
    console.error(`${label} failed:`, error.message);
  }
}

// Returns { status: 'ok' } or 'no_application', 'not_editable' or { status: 'not_ready', problems }.
export async function submitApplication({ vendor, ip }) {
  const session = await mongoose.startSession();
  let outcome;
  try {
    await session.withTransaction(async () => {
      // This function can run again after a conflict, so it starts from a clean slate.
      outcome = { status: 'ok' };

      const application = await Application.findOne({ vendorId: vendor._id, live: true })
        .select(SENSITIVE_SELECT)
        .session(session);
      if (!application) {
        outcome = { status: 'no_application' };
        return;
      }
      if (!EDITABLE_STATUSES.includes(application.status)) {
        outcome = { status: 'not_editable' };
        return;
      }

      const owner = await User.findById(vendor._id).select('firstName lastName phone').session(session);
      const documents = await VendorDocument.find({ applicationId: application._id }, null, { session });

      const result = await runChecks({ application, vendor: owner, documents, session });
      if (!result.ready) {
        outcome = { status: 'not_ready', problems: result.problems };
        return;
      }

      const now = new Date();
      const changed = await Application.updateOne(
        { _id: application._id, vendorId: vendor._id, live: true, status: { $in: EDITABLE_STATUSES } },
        {
          $set: { status: 'awaiting_assignment', submittedAt: now, updatedAt: now },
          $push: {
            history: {
              from: application.status,
              to: 'awaiting_assignment',
              at: now,
              byId: vendor._id,
              byRole: vendor.role,
            },
          },
        },
        { session }
      );
      if (changed.matchedCount !== 1) {
        outcome = { status: 'not_editable' };
        return;
      }

      await recordAudit({
        actor: vendor,
        action: 'application.submitted',
        targetType: 'application',
        targetId: application._id,
        details: { from: application.status, documents: documents.length },
        ip,
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  if (outcome.status === 'ok') {
    await safely('Application receipt email', () =>
      sendApplicationSubmittedEmail({ to: vendor.email, firstName: vendor.firstName })
    );
  }
  return outcome;
}

// Returns { status: 'ok' | 'no_application' | 'cannot_withdraw' }.
export async function withdrawApplication({ vendor, ip }) {
  const session = await mongoose.startSession();
  let outcome;
  try {
    await session.withTransaction(async () => {
      outcome = { status: 'ok' };

      const application = await Application.findOne({ vendorId: vendor._id, live: true })
        .select('status')
        .session(session);
      if (!application) {
        outcome = { status: 'no_application' };
        return;
      }
      if (!WITHDRAWABLE_STATUSES.includes(application.status)) {
        outcome = { status: 'cannot_withdraw' };
        return;
      }

      const now = new Date();
      const changed = await Application.updateOne(
        { _id: application._id, vendorId: vendor._id, live: true, status: { $in: WITHDRAWABLE_STATUSES } },
        {
          $set: { status: 'withdrawn', live: false, withdrawnAt: now, updatedAt: now },
          $push: {
            history: {
              from: application.status,
              to: 'withdrawn',
              at: now,
              byId: vendor._id,
              byRole: vendor.role,
            },
          },
        },
        { session }
      );
      if (changed.matchedCount !== 1) {
        outcome = { status: 'cannot_withdraw' };
        return;
      }

      await recordAudit({
        actor: vendor,
        action: 'application.withdrawn',
        targetType: 'application',
        targetId: application._id,
        details: { from: application.status },
        ip,
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  if (outcome.status === 'ok') {
    await safely('Application withdrawal email', () =>
      sendApplicationWithdrawnEmail({ to: vendor.email, firstName: vendor.firstName })
    );
  }
  return outcome;
}

// The applicant sees from, to and when, and never who did it (decision 121). Returns null when
// the vendor has no application at all.
export async function getHistory(vendorId) {
  const application =
    (await Application.findOne({ vendorId, live: true }).select('history')) ??
    (await Application.findOne({ vendorId }).sort({ createdAt: -1 }).select('history'));
  if (!application) return null;
  return application.history.map(({ from, to, at }) => ({ from, to, at }));
}