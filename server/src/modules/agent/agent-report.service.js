import mongoose from 'mongoose';
import { Application } from '../vendors/application.model.js';
import { recordAudit } from '../audit/audit.service.js';
import { AGENT_VISIBLE_STATUSES } from './agent.constants.js';

// Returns { status: 'ok' | 'not_found' | 'not_reportable' }.
export async function submitReport({ agent, applicationId, data, ip }) {
  const session = await mongoose.startSession();
  let outcome;
  try {
    await session.withTransaction(async () => {
      // This function can run again after a conflict, so it starts from a clean slate.
      outcome = { status: 'ok' };

      // Only this agent's own case, in a status they can see (decision 129).
      const application = await Application.findOne({
        _id: applicationId,
        assignedAgentId: agent._id,
        status: { $in: AGENT_VISIBLE_STATUSES },
        submittedAt: { $ne: null },
      })
        .select('status')
        .session(session);
      if (!application) {
        outcome = { status: 'not_found' };
        return;
      }
      if (application.status !== 'assigned') {
        outcome = { status: 'not_reportable' };
        return;
      }

      const now = new Date();
      const report = {
        agentId: agent._id,
        recommendation: data.recommendation,
        checklist: data.checklist,
        at: now,
      };
      if (data.notes) report.notes = data.notes;

      const changed = await Application.updateOne(
        { _id: application._id, assignedAgentId: agent._id, status: 'assigned', live: true },
        {
          $set: { status: 'report_received', updatedAt: now },
          $push: {
            reports: report,
            history: {
              from: 'assigned',
              to: 'report_received',
              at: now,
              byId: agent._id,
              byRole: agent.role,
            },
          },
        },
        { session }
      );
      if (changed.matchedCount !== 1) {
        outcome = { status: 'not_reportable' };
        return;
      }

      // The notes are never copied into the audit log (decision 130).
      await recordAudit({
        actor: agent,
        action: 'application.report_submitted',
        targetType: 'application',
        targetId: application._id,
        details: { recommendation: data.recommendation, hasNotes: Boolean(data.notes) },
        ip,
        session,
      });
    });
  } finally {
    await session.endSession();
  }
  return outcome;
}