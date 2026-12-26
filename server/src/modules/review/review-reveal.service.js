import { Application } from '../vendors/application.model.js';
import { FIELD } from '../vendors/application.constants.js';
import { decryptField, fieldContext } from '../../utils/field-crypto.js';
import { recordAudit } from '../audit/audit.service.js';

// Where each revealable value is stored. Only the requested one is ever loaded (decision 138).
const SOURCES = Object.freeze({
  [FIELD.idNumber]: 'personal.idNumberEnc',
  [FIELD.bankAccountNumber]: 'bank.accountNumberEnc',
  [FIELD.guarantorFirstPhone]: 'guarantors.first.phoneEnc',
  [FIELD.guarantorFirstAddress]: 'guarantors.first.addressEnc',
  [FIELD.guarantorSecondPhone]: 'guarantors.second.phoneEnc',
  [FIELD.guarantorSecondAddress]: 'guarantors.second.addressEnc',
});

// Returns { status: 'ok', value } or 'not_found', 'not_provided' or 'unavailable'. The audit
// record is written before the value is returned, and if it fails this throws and nothing is shown.
export async function revealValue({ reviewer, applicationId, field, reason, ip }) {
  const path = SOURCES[field];

  const application = await Application.findOne({
    _id: applicationId,
    submittedAt: { $ne: null },
  }).select(`+${path}`);
  if (!application) return { status: 'not_found' };

  const stored = application.get(path);
  if (!stored) return { status: 'not_provided' };

  let value;
  try {
    value = decryptField(stored, fieldContext('application', application._id, field));
  } catch {
    // The value is never logged, and neither is anything that could hold part of it.
    console.error(`A protected value could not be read (application ${application._id}, ${field}).`);
    return { status: 'unavailable' };
  }

  await recordAudit({
    actor: reviewer,
    action: 'sensitive.revealed',
    targetType: 'application',
    targetId: application._id,
    details: { field, reason },
    ip,
  });

  return { status: 'ok', value };
}