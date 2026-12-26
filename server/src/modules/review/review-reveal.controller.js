import { failure } from '../../utils/api-response.js';
import { validateBody } from '../../utils/validate.js';
import { stripBlanks } from '../vendors/application.validators.js';
import { revealSchema } from './reveal.validators.js';
import { revealValue } from './review-reveal.service.js';

const ID = /^[a-f0-9]{24}$/i;

const notFound = (res) =>
  res.status(404).json(failure('NOT_FOUND', 'That application was not found.'));

export async function reveal(req, res) {
  if (!ID.test(req.params.applicationId)) return notFound(res);
  const data = validateBody(revealSchema, stripBlanks(req.body), res);
  if (!data) return;

  const result = await revealValue({
    reviewer: req.auth.user,
    applicationId: req.params.applicationId,
    field: data.field,
    reason: data.reason,
    ip: req.ip,
  });

  if (result.status === 'not_found') return notFound(res);
  if (result.status === 'not_provided') {
    return res.status(409).json(failure('NOT_PROVIDED', 'That value was not provided.'));
  }
  if (result.status === 'unavailable') {
    return res
      .status(500)
      .json(failure('VALUE_UNAVAILABLE', 'That value cannot be read right now.'));
  }
  res.status(200).json({
    success: true,
    data: { field: data.field, reason: data.reason, value: result.value },
  });
}