import { Application } from '../vendors/application.model.js';
import { FIELD } from '../vendors/application.constants.js';
import { decryptField, fieldContext } from '../../utils/field-crypto.js';
import { recordAudit } from '../audit/audit.service.js';
import { AGENT_VISIBLE_STATUSES } from './agent.constants.js';

// Only these four hidden values are asked for by name. The ID number and the bank account number
// stay hidden, so they are not even loaded here (decision 133). Naming only "+" fields keeps the
// ordinary fields, and avoids asking for the same field twice.
const GUARANTOR_VALUES =
  '+guarantors.first.phoneEnc +guarantors.first.addressEnc ' +
  '+guarantors.second.phoneEnc +guarantors.second.addressEnc';

const SLOTS = {
  first: { phone: FIELD.guarantorFirstPhone, address: FIELD.guarantorFirstAddress },
  second: { phone: FIELD.guarantorSecondPhone, address: FIELD.guarantorSecondAddress },
};

// A missing or unreadable value comes back as null.
function readValue(application, stored, fieldName) {
  if (!stored) return null;
  try {
    return decryptField(stored, fieldContext('application', application._id, fieldName));
  } catch {
    return null;
  }
}

// Returns { status: 'ok', guarantors } or 'not_found' or 'not_available'. The audit record is
// written before the values are returned, and if it fails this throws and nothing is shown.
export async function revealGuarantorContacts({ agent, applicationId, ip }) {
  const application = await Application.findOne({
    _id: applicationId,
    assignedAgentId: agent._id,
    status: { $in: AGENT_VISIBLE_STATUSES },
    submittedAt: { $ne: null },
  }).select(GUARANTOR_VALUES);

  if (!application) return { status: 'not_found' };
  if (application.status !== 'assigned') return { status: 'not_available' };

  const guarantors = {};
  let provided = 0;
  for (const [slot, names] of Object.entries(SLOTS)) {
    const stored = application.guarantors?.[slot];
    const phone = readValue(application, stored?.phoneEnc, names.phone);
    const address = readValue(application, stored?.addressEnc, names.address);
    if (phone) provided += 1;
    if (address) provided += 1;
    guarantors[slot] = { name: stored?.name ?? null, phone, address };
  }

  await recordAudit({
    actor: agent,
    action: 'sensitive.revealed',
    targetType: 'application',
    targetId: application._id,
    details: { reason: 'guarantor_contact', provided },
    ip,
  });

  return { status: 'ok', guarantors };
}