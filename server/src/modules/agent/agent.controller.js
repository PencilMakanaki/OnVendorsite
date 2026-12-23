import { failure } from '../../utils/api-response.js';
import { AGENT_VISIBLE_STATUSES } from './agent.constants.js';
import { getAssignedDetail, listAssigned } from './agent.service.js';

const ID = /^[a-f0-9]{24}$/i;

// One answer for every case that is not the agent's, whatever the reason (decision 129).
const notFound = (res) =>
  res.status(404).json(failure('NOT_FOUND', 'That application was not found.'));

// Anything that is not a plain string is refused, which also refuses repeated parameters.
function parseListQuery(query) {
  const fields = {};

  const status = query.status;
  if (status !== undefined && (typeof status !== 'string' || !AGENT_VISIBLE_STATUSES.includes(status))) {
    fields.status = 'Choose a status from the list.';
  }

  const readNumber = (name, fallback, min, max) => {
    const raw = query[name];
    if (raw === undefined) return fallback;
    if (typeof raw !== 'string' || !/^\d{1,6}$/.test(raw) || Number(raw) < min || Number(raw) > max) {
      fields[name] = `${name} must be a whole number from ${min} to ${max}.`;
      return fallback;
    }
    return Number(raw);
  };

  const page = readNumber('page', 1, 1, 100000);
  const pageSize = readNumber('pageSize', 20, 1, 50);
  return { fields, values: { status, page, pageSize } };
}

export async function list(req, res) {
  const { fields, values } = parseListQuery(req.query);
  if (Object.keys(fields).length > 0) {
    return res.status(400).json(failure('VALIDATION_FAILED', 'Some fields need attention.', fields));
  }
  res
    .status(200)
    .json({ success: true, data: await listAssigned({ agentId: req.auth.user._id, ...values }) });
}

export async function detail(req, res) {
  if (!ID.test(req.params.applicationId)) return notFound(res);
  const application = await getAssignedDetail(req.auth.user._id, req.params.applicationId);
  if (!application) return notFound(res);
  res.status(200).json({ success: true, data: { application } });
}