import { z } from 'zod';
import { failure } from '../../utils/api-response.js';
import { validateBody } from '../../utils/validate.js';
import { revealGuarantorContacts } from './agent-contacts.service.js';

const ID = /^[a-f0-9]{24}$/i;

// The request carries no fields at all: the route itself is the reason (decision 133).
const emptyBody = z.strictObject({});

// One answer for every case that is not the agent's, whatever the reason (decision 129).
const notFound = (res) =>
  res.status(404).json(failure('NOT_FOUND', 'That application was not found.'));

export async function guarantorContacts(req, res) {
  if (!ID.test(req.params.applicationId)) return notFound(res);
  if (!validateBody(emptyBody, req.body ?? {}, res)) return;

  const result = await revealGuarantorContacts({
    agent: req.auth.user,
    applicationId: req.params.applicationId,
    ip: req.ip,
  });

  if (result.status === 'not_found') return notFound(res);
  if (result.status === 'not_available') {
    return res
      .status(409)
      .json(
        failure(
          'NOT_AVAILABLE',
          'Guarantor details are available only while a case is waiting for your report.'
        )
      );
  }
  res.status(200).json({ success: true, data: { guarantors: result.guarantors } });
}