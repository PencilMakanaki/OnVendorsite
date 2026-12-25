import { toApplicantView } from '../vendors/application.presenter.js';

const fullName = (person) => (person ? `${person.firstName} ${person.lastName}`.trim() : null);
const idText = (value) => (value ? String(value) : null);
const agentView = (agent) => (agent ? { id: String(agent._id), name: fullName(agent) } : null);

// The list never loads protected values, only what is shown here (decision 128).
export function toListItem(application, { vendor, agent }) {
  return {
    id: String(application._id),
    status: application.status,
    submittedAt: application.submittedAt,
    vendorName: fullName(vendor),
    businessName: application.business?.businessName ?? null,
    assignedAgent: agentView(agent),
  };
}

// Reviewers always see the latest decision, with who made it (decision 135).
function lastDecisionView(application, decider) {
  const last = application.lastDecision;
  if (!last) return null;
  return {
    outcome: last.outcome,
    message: last.message ?? null,
    at: last.at,
    decidedBy: decider
      ? { id: String(decider._id), name: fullName(decider) }
      : { id: idText(last.byId), name: null },
  };
}

// Protected values come through toApplicantView, so they are masked exactly as the applicant
// sees them. "application" must have been loaded with SENSITIVE_SELECT.
export async function toReviewerDetail(application, { vendor, agent, decider, documents }) {
  const view = await toApplicantView(application);
  delete view.canEdit;
  // The reviewer sees the full lastDecision below, and not the applicant's version.
  delete view.decision;

  return {
    id: String(application._id),
    ...view,
    previousApplicationId: idText(application.previousApplicationId),
    submittedAt: application.submittedAt ?? null,
    vendor: vendor
      ? {
          id: String(vendor._id),
          firstName: vendor.firstName,
          lastName: vendor.lastName,
          email: vendor.email,
          phone: vendor.phone ?? null,
        }
      : null,
    assignedAgent: agentView(agent),
    assignedAt: application.assignedAt ?? null,
    lastDecision: lastDecisionView(application, decider),
    history: application.history.map((entry) => ({
      from: entry.from ?? null,
      to: entry.to,
      at: entry.at,
      byRole: entry.byRole ?? null,
      byId: idText(entry.byId),
    })),
    documents: documents.documents,
    requirements: documents.requirements,
  };
}

export function toAssignmentSummary(application, agent) {
  return { id: String(application._id), status: application.status, assignedAgent: agentView(agent) };
}