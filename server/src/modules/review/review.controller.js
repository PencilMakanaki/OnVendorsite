import { z } from 'zod';
import { failure } from '../../utils/api-response.js';
import { validateBody } from '../../utils/validate.js';
import { APPLICATION_STATUSES } from '../vendors/application.constants.js';
import {
  assignApplication,
  assignmentSummary,
  getApplicationDetail,
  listAgents,
  listApplications,
} from './review.service.js';

const ID = /^[a-f0-9]{24}$/i;

const assignSchema = z.strictObject({
  agentId: z
    .string({ message: 'Choose an agent from the list.' })
    .regex(ID, 'Choose an agent from the list.'),
});

const notFound = (res) =>
  res.status(404).json(failure('NOT_FOUND', 'That application was not found.'));

// Returns { fields, values }. Anything that is not a plain string is refused, which also
// refuses repeated parameters.
function parseListQuery(query) {
  const fields = {};

  const status = query.status;
  if (status !== undefined && (typeof status !== 'string' || !APPLICATION_STATUSES.includes(status))) {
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
  res.status(200).json({ success: true, data: await listApplications(values) });
}

export async function detail(req, res) {
  if (!ID.test(req.params.applicationId)) return notFound(res);
  const application = await getApplicationDetail(req.params.applicationId);
  if (!application) return notFound(res);
  res.status(200).json({ success: true, data: { application } });
}

export async function agents(req, res) {
  res.status(200).json({ success: true, data: { agents: await listAgents() } });
}

export async function assign(req, res) {
  if (!ID.test(req.params.applicationId)) return notFound(res);
  const data = validateBody(assignSchema, req.body, res);
  if (!data) return;

  const result = await assignApplication({
    reviewer: req.auth.user,
    applicationId: req.params.applicationId,
    agentId: data.agentId,
    ip: req.ip,
  });

  if (result.status === 'not_found') return notFound(res);
  if (result.status === 'not_assignable') {
    return res
      .status(409)
      .json(failure('NOT_ASSIGNABLE', 'This application cannot be assigned in its current state.'));
  }
  if (result.status === 'invalid_agent') {
    return res
      .status(400)
      .json(failure('VALIDATION_FAILED', 'Some fields need attention.', { agentId: 'Choose an active agent.' }));
  }
  res
    .status(200)
    .json({ success: true, data: { application: await assignmentSummary(req.params.applicationId) } });
}