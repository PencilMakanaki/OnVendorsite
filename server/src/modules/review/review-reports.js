import { failure } from '../../utils/api-response.js';
import { Application } from '../vendors/application.model.js';
import { User } from '../users/user.model.js';
import { toAgentReport } from '../agent/agent.presenter.js';

const ID = /^[a-f0-9]{24}$/i;

// Every report in the order it was made, so earlier rounds are never lost (decision 131).
export async function reports(req, res) {
  const notFound = () => res.status(404).json(failure('NOT_FOUND', 'That application was not found.'));
  if (!ID.test(req.params.applicationId)) return notFound();

  const application = await Application.findOne({
    _id: req.params.applicationId,
    submittedAt: { $ne: null },
  }).select('reports');
  if (!application) return notFound();

  const agents = await User.find({ _id: { $in: application.reports.map((item) => item.agentId) } }).select(
    'firstName lastName'
  );
  const byId = new Map(agents.map((person) => [String(person._id), person]));

  res.status(200).json({
    success: true,
    data: {
      reports: application.reports.map((item) => {
        const person = byId.get(String(item.agentId));
        return {
          agent: {
            id: String(item.agentId),
            name: person ? `${person.firstName} ${person.lastName}`.trim() : null,
          },
          ...toAgentReport(item),
        };
      }),
    },
  });
}