import { decryptField, fieldContext, maskValue } from '../../utils/field-crypto.js';
import { Category } from '../catalog/category.model.js';
import { EDITABLE_STATUSES, FIELD } from './application.constants.js';

// Asks for the encrypted values too. They never leave the server (decision 105).
export const SENSITIVE_SELECT =
  '+personal.idNumberEnc +bank.accountNumberEnc +guarantors.first.phoneEnc ' +
  '+guarantors.first.addressEnc +guarantors.second.phoneEnc +guarantors.second.addressEnc';

// Says whether a protected value was given and, for some, shows the last four characters
// (only when the value is long enough). A value that cannot be read shows as hidden.
function protectedField(application, stored, fieldName, showEnd) {
  if (!stored) return { provided: false };
  if (!showEnd) return { provided: true };
  try {
    const value = decryptField(stored, fieldContext('application', application._id, fieldName));
    return { provided: true, masked: maskValue(value) };
  } catch {
    return { provided: true, masked: '****' };
  }
}

const address = (value) =>
  value ? { line1: value.line1, city: value.city, state: value.state } : null;

const day = (date) => (date ? date.toISOString().slice(0, 10) : null);

function guarantorView(application, slot, phoneField, addressField) {
  const stored = application.guarantors?.[slot];
  return {
    name: stored?.name ?? null,
    phone: protectedField(application, stored?.phoneEnc, phoneField, true),
    address: protectedField(application, stored?.addressEnc, addressField, false),
  };
}

// The applicant sees the latest decision only while the status still matches it, so a message
// that has been dealt with disappears once the application is sent again (decision 135). It
// never says who decided.
const STATUS_OF_OUTCOME = Object.freeze({
  approved: 'approved',
  changes_requested: 'changes_requested',
  rejected: 'rejected',
});

function decisionView(application) {
  const last = application.lastDecision;
  if (!last || STATUS_OF_OUTCOME[last.outcome] !== application.status) return null;
  return { outcome: last.outcome, message: last.message ?? null, at: last.at };
}

// The only shape of an application that is ever sent to the applicant.
export async function toApplicantView(application) {
  const { personal, business, bank } = application;
  const category = business?.categorySlug
    ? await Category.findOne({ slug: business.categorySlug }).select('name')
    : null;
  const gps = business?.gps;

  return {
    status: application.status,
    canEdit: EDITABLE_STATUSES.includes(application.status),
    startedAfterEarlierApplication: Boolean(application.previousApplicationId),
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
    decision: decisionView(application),
    personal: {
      residentialAddress: address(personal?.residentialAddress),
      idType: personal?.idType ?? null,
      idNumber: protectedField(application, personal?.idNumberEnc, FIELD.idNumber, true),
      idExpiry: day(personal?.idExpiry),
    },
    business: {
      businessName: business?.businessName ?? null,
      cacNumber: business?.cacNumber ?? null,
      registrationType: business?.registrationType ?? null,
      businessAddress: address(business?.businessAddress),
      gps: gps && gps.latitude != null && gps.longitude != null
        ? { latitude: gps.latitude, longitude: gps.longitude }
        : null,
      categorySlug: business?.categorySlug ?? null,
      categoryName: category?.name ?? null,
      tin: business?.tin ?? null,
    },
    bank: {
      bankName: bank?.bankName ?? null,
      accountName: bank?.accountName ?? null,
      accountNumber: protectedField(application, bank?.accountNumberEnc, FIELD.bankAccountNumber, true),
    },
    guarantors: {
      first: guarantorView(application, 'first', FIELD.guarantorFirstPhone, FIELD.guarantorFirstAddress),
      second: guarantorView(application, 'second', FIELD.guarantorSecondPhone, FIELD.guarantorSecondAddress),
    },
  };
}