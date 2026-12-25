import { toApplicantView } from '../vendors/application.presenter.js';
import { CHECKLIST_ITEMS } from './agent.constants.js';

const fullName = (person) => (person ? `${person.firstName} ${person.lastName}`.trim() : null);

// No protected values are loaded for the list (decision 129).
export function toAgentListItem(application, vendor) {
  const address = application.business?.businessAddress;
  return {
    id: String(application._id),
    status: application.status,
    assignedAt: application.assignedAt ?? null,
    applicantName: fullName(vendor),
    businessName: application.business?.businessName ?? null,
    businessCity: address?.city ?? null,
    businessState: address?.state ?? null,
  };
}

export function toAgentReport(report) {
  return {
    recommendation: report.recommendation,
    checklist: Object.fromEntries(
      CHECKLIST_ITEMS.map((item) => [item, Boolean(report.checklist?.[item])])
    ),
    notes: report.notes ?? null,
    at: report.at,
  };
}

// Protected values come through toApplicantView, so they are masked exactly as the applicant
// sees them. "application" must have been loaded with SENSITIVE_SELECT.
export async function toAgentDetail(application, { vendor, documents, agentId }) {
  const view = await toApplicantView(application);
  delete view.canEdit;
  // The message is written for the applicant, so an agent does not see it (decision 135).
  delete view.decision;

  const ownReports = application.reports.filter((report) => String(report.agentId) === String(agentId));

  return {
    id: String(application._id),
    ...view,
    submittedAt: application.submittedAt ?? null,
    assignedAt: application.assignedAt ?? null,
    applicant: vendor
      ? { firstName: vendor.firstName, lastName: vendor.lastName, phone: vendor.phone ?? null }
      : null,
    history: application.history.map(({ from, to, at }) => ({ from: from ?? null, to, at })),
    documents: documents.documents,
    requirements: documents.requirements,
    reports: ownReports.map(toAgentReport),
  };
}