import { failure } from '../../utils/api-response.js';
import { validateBody } from '../../utils/validate.js';
import { stripBlanks } from '../vendors/application.validators.js';
import { decisionSchema } from './review.validators.js';
import { decideApplication } from './review-decision.service.js';

const ID = /^[a-f0-9]{24}$/i;

const notFound = (res) =>
  res.status(404).json(failure('NOT_FOUND', 'That application was not found.'));

export async function decide(req, res) {
  if (!ID.test(req.params.applicationId)) return notFound(res);
  const data = validateBody(decisionSchema, stripBlanks(req.body), res);
  if (!data) return;

  const result = await decideApplication({
    reviewer: req.auth.user,
    applicationId: req.params.applicationId,
    data,
    ip: req.ip,
  });

  if (result.status === 'not_found') return notFound(res);
  if (result.status === 'not_decidable') {
    return res
      .status(409)
      .json(failure('NOT_DECIDABLE', 'This application cannot be decided in its current state.'));
  }
  res.status(200).json({ success: true, data: { application: result.application } });
}