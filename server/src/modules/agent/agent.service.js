import { Application } from '../vendors/application.model.js';
import { User } from '../users/user.model.js';
import { SENSITIVE_SELECT } from '../vendors/application.presenter.js';
import { listDocuments } from '../vendors/document.service.js';
import { AGENT_VISIBLE_STATUSES } from './agent.constants.js';
import { toAgentDetail, toAgentListItem } from './agent.presenter.js';

// The only way an agent reaches an application: it is assigned to them, in a visible status, and
// was really submitted (decision 129).
const mine = (agentId) => ({
  assignedAgentId: agentId,
  status: { $in: AGENT_VISIBLE_STATUSES },
  submittedAt: { $ne: null },
});

export async function listAssigned({ agentId, status, page, pageSize }) {
  const filter = mine(agentId);
  if (status) filter.status = status;

  const [total, applications] = await Promise.all([
    Application.countDocuments(filter),
    Application.find(filter)
      .sort({ assignedAt: 1, _id: 1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .select(
        'status assignedAt vendorId business.businessName business.businessAddress.city business.businessAddress.state'
      ),
  ]);

  const owners = await User.find({ _id: { $in: applications.map((item) => item.vendorId) } }).select(
    'firstName lastName'
  );
  const byId = new Map(owners.map((owner) => [String(owner._id), owner]));

  return {
    applications: applications.map((item) => toAgentListItem(item, byId.get(String(item.vendorId)))),
    page,
    pageSize,
    total,
  };
}

// Returns null when this agent has no such case.
export async function getAssignedDetail(agentId, applicationId) {
  const application = await Application.findOne({ _id: applicationId, ...mine(agentId) }).select(
    SENSITIVE_SELECT
  );
  if (!application) return null;

  const [vendor, documents] = await Promise.all([
    User.findById(application.vendorId).select('firstName lastName phone'),
    listDocuments(application._id),
  ]);
  return toAgentDetail(application, { vendor, documents, agentId });
}