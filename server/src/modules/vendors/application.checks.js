import { decryptField, fieldContext } from '../../utils/field-crypto.js';
import { Category } from '../catalog/category.model.js';
import { DOCUMENT_KINDS, KIND_NAMES } from './document.constants.js';
import { FIELD, ID_TYPES_WITH_EXPIRY } from './application.constants.js';

const SLOTS = {
  first: {
    label: 'first guarantor',
    phone: FIELD.guarantorFirstPhone,
    address: FIELD.guarantorFirstAddress,
  },
  second: {
    label: 'second guarantor',
    phone: FIELD.guarantorSecondPhone,
    address: FIELD.guarantorSecondAddress,
  },
};

const present = (value) =>
  typeof value === 'string' ? value.trim() !== '' : value !== undefined && value !== null;

// Case, spaces and accents are folded, so "ADA  obi" and "Ada Obi" are the same name.
export function normaliseName(name) {
  return String(name ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const startOfTodayUtc = (now) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

// An unreadable protected value counts as missing, so the applicant is asked for it again.
function readProtected(application, stored, fieldName) {
  if (!stored) return null;
  try {
    return decryptField(stored, fieldContext('application', application._id, fieldName));
  } catch {
    return null;
  }
}

// "application" must have been loaded with the protected values (SENSITIVE_SELECT).
// "vendor" needs firstName, lastName and phone. Messages never repeat a stored value.
export async function runChecks({ application, vendor, documents, now = new Date(), session = null }) {
  const problems = [];
  const add = (code, section, field, message) => problems.push({ code, section, field, message });
  const requireText = (value, section, field, message) => {
    if (!present(value)) add('MISSING', section, field, message);
  };
  const requireAddress = (address, section, field, label) => {
    requireText(address?.line1, section, `${field}.line1`, `Enter the ${label} street address.`);
    requireText(address?.city, section, `${field}.city`, `Enter the ${label} city.`);
    requireText(address?.state, section, `${field}.state`, `Enter the ${label} state.`);
  };

  const personal = application.personal;
  requireAddress(personal?.residentialAddress, 'personal', 'residentialAddress', 'home');
  requireText(personal?.idType, 'personal', 'idType', 'Choose the type of your ID.');
  requireText(
    readProtected(application, personal?.idNumberEnc, FIELD.idNumber),
    'personal',
    'idNumber',
    'Enter your ID number.'
  );
  if (!personal?.idExpiry) {
    if (ID_TYPES_WITH_EXPIRY.includes(personal?.idType)) {
      add('MISSING', 'personal', 'idExpiry', 'Enter the expiry date of your ID.');
    }
  } else if (personal.idExpiry < startOfTodayUtc(now)) {
    add('ID_EXPIRED', 'personal', 'idExpiry', 'Your ID has expired. Use a valid one and update the date.');
  }

  const business = application.business;
  requireText(business?.businessName, 'business', 'businessName', 'Enter the business name.');
  requireText(business?.cacNumber, 'business', 'cacNumber', 'Enter the CAC registration number.');
  requireText(business?.registrationType, 'business', 'registrationType', 'Choose the registration type.');
  requireAddress(business?.businessAddress, 'business', 'businessAddress', 'business');
  if (business?.gps?.latitude == null || business?.gps?.longitude == null) {
    add('MISSING', 'business', 'gps', 'Enter the business location (latitude and longitude).');
  }
  if (!present(business?.categorySlug)) {
    add('MISSING', 'business', 'categorySlug', 'Choose a business category.');
  } else {
    const category = await Category.findOne({ slug: business.categorySlug, active: true })
      .select('_id')
      .session(session);
    if (!category) {
      add('CATEGORY_INACTIVE', 'business', 'categorySlug', 'That category is no longer available. Choose another.');
    }
  }

  const bank = application.bank;
  requireText(bank?.bankName, 'bank', 'bankName', 'Enter the bank name.');
  requireText(bank?.accountName, 'bank', 'accountName', 'Enter the account name.');
  requireText(
    readProtected(application, bank?.accountNumberEnc, FIELD.bankAccountNumber),
    'bank',
    'accountNumber',
    'Enter the bank account number.'
  );

  const people = {};
  for (const [slot, names] of Object.entries(SLOTS)) {
    const stored = application.guarantors?.[slot];
    const phone = readProtected(application, stored?.phoneEnc, names.phone);
    const address = readProtected(application, stored?.addressEnc, names.address);
    requireText(stored?.name, 'guarantors', `${slot}.name`, `Enter the ${names.label}'s name.`);
    requireText(phone, 'guarantors', `${slot}.phone`, `Enter the ${names.label}'s phone number.`);
    requireText(address, 'guarantors', `${slot}.address`, `Enter the ${names.label}'s address.`);
    people[slot] = { name: normaliseName(stored?.name), phone };
  }

  if (people.first.name && people.first.name === people.second.name) {
    add('GUARANTOR_DUPLICATE', 'guarantors', 'second.name', 'The two guarantors must be different people, but their names are the same.');
  }
  if (people.first.phone && people.first.phone === people.second.phone) {
    add('GUARANTOR_DUPLICATE', 'guarantors', 'second.phone', 'The two guarantors must have different phone numbers.');
  }
  const applicantName = normaliseName(`${vendor?.firstName ?? ''} ${vendor?.lastName ?? ''}`);
  for (const [slot, names] of Object.entries(SLOTS)) {
    if (people[slot].name && applicantName && people[slot].name === applicantName) {
      add('GUARANTOR_IS_APPLICANT', 'guarantors', `${slot}.name`, `The ${names.label} cannot be you.`);
    }
    if (people[slot].phone && vendor?.phone && people[slot].phone === vendor.phone) {
      add('GUARANTOR_IS_APPLICANT', 'guarantors', `${slot}.phone`, `The ${names.label} must have a different phone number from yours.`);
    }
  }

  for (const kind of KIND_NAMES) {
    const rule = DOCUMENT_KINDS[kind];
    const count = documents.filter((document) => document.kind === kind).length;
    if (count < rule.required) {
      add('MISSING_DOCUMENT', 'documents', kind, `Upload the required document: ${rule.label}.`);
    }
  }

  const seen = new Set();
  const repeated = documents.some((document) => {
    if (seen.has(document.contentHash)) return true;
    seen.add(document.contentHash);
    return false;
  });
  if (repeated) {
    add('DUPLICATE_FILE', 'documents', 'duplicate', 'The same file was uploaded for more than one document. Each document must be a different file.');
  }

  return { ready: problems.length === 0, problems };
}