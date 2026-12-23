import { failure } from '../../utils/api-response.js';
import { validateBody } from '../../utils/validate.js';
import { stripBlanks } from '../vendors/application.validators.js';
import { reportSchema } from './agent.validators.js';
import { submitReport } from './agent-report.service.js';
import { getAssignedDetail } from './agent.service.js';

const ID = /^[a-f0-9]{24}$/i;

// One answer for every case that is not the agent's, whatever the reason (decision 129).
const notFound = (res) =>
  res.status(404).json(failure('NOT_FOUND', 'That application was not found.'));

export async function report(req, res) {
  if (!ID.test(req.params.applicationId)) return notFound(res);
  const data = validateBody(reportSchema, stripBlanks(req.body), res);
  if (!data) return;

  const result = await submitReport({
    agent: req.auth.user,
    applicationId: req.params.applicationId,
    data,
    ip: req.ip,
  });

  if (result.status === 'not_found') return notFound(res);
  if (result.status === 'not_reportable') {
    return res
      .status(409)
      .json(failure('NOT_REPORTABLE', 'A report has already been sent for this case.'));
  }

  const application = await getAssignedDetail(req.auth.user._id, req.params.applicationId);
  res.status(200).json({ success: true, data: { application } });
}