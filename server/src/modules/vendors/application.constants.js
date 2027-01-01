export const APPLICATION_STATUSES = Object.freeze([
  'draft',
  'awaiting_assignment',
  'assigned',
  'report_received',
  'changes_requested',
  'approved',
  'rejected',
  'withdrawn',
]);

// The applicant can edit only in these two (decision 103).
export const EDITABLE_STATUSES = Object.freeze(['draft', 'changes_requested']);

export const ID_TYPES = Object.freeze([
  'national_id',
  'voters_card',
  'drivers_licence',
  'international_passport',
]);

// Only these must come with an expiry date. The others may have none (decision 152).
export const ID_TYPES_WITH_EXPIRY = Object.freeze(['drivers_licence', 'international_passport']);

export const REGISTRATION_TYPES = Object.freeze([
  'business_name',
  'limited_company',
  'partnership',
  'incorporated_trustees',
  'other',
]);

export const SECTIONS = Object.freeze(['personal', 'business', 'bank', 'guarantors']);

// Live means any status except rejected and withdrawn (decision 103).
export function isLiveStatus(status) {
  return status !== 'rejected' && status !== 'withdrawn';
}

// The names that tie each encrypted value to one place (decision 105).
export const FIELD = Object.freeze({
  idNumber: 'idNumber',
  bankAccountNumber: 'bankAccountNumber',
  guarantorFirstPhone: 'guarantorFirstPhone',
  guarantorFirstAddress: 'guarantorFirstAddress',
  guarantorSecondPhone: 'guarantorSecondPhone',
  guarantorSecondAddress: 'guarantorSecondAddress',
});