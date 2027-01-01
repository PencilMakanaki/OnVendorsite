import { dateProblem, dateToParts, partsToDate } from './form-parts.js';

export const PERSONAL_FIELDS = [
  'residentialAddress.line1',
  'residentialAddress.city',
  'residentialAddress.state',
  'idType',
  'idNumber',
  'idExpiry',
];

export const ID_TYPE_OPTIONS = [
  { value: 'national_id', label: 'National ID' },
  { value: 'voters_card', label: "Voter's card" },
  { value: 'drivers_licence', label: "Driver's licence" },
  { value: 'international_passport', label: 'International passport' },
];

// The same rule as the server's checks (decision 152).
export const needsExpiry = (idType) =>
  ['drivers_licence', 'international_passport'].includes(idType);

const ID_NUMBER = /^[A-Za-z0-9][A-Za-z0-9 /-]{2,38}[A-Za-z0-9]$/;

// The keys are the names the server uses in its error messages, and the ids on the page.
export function personalValues({ personal }) {
  return {
    'residentialAddress.line1': personal.residentialAddress?.line1 ?? '',
    'residentialAddress.city': personal.residentialAddress?.city ?? '',
    'residentialAddress.state': personal.residentialAddress?.state ?? '',
    idType: personal.idType ?? '',
    idNumber: '',
    idExpiry: dateToParts(personal.idExpiry),
  };
}

export function personalProblems(values) {
  const errors = {};
  const idNumber = values.idNumber.trim();
  if (idNumber && !ID_NUMBER.test(idNumber)) {
    errors.idNumber = 'The ID number must be 4 to 40 letters, digits, spaces, hyphens or slashes';
  }
  const expiry = dateProblem(values.idExpiry);
  if (expiry) errors.idExpiry = expiry;
  return errors;
}

// Every field is sent, because the server clears an ordinary field that is missing or blank.
// A blank ID number leaves the saved one alone (decision 104).
export function personalBody(values) {
  return {
    residentialAddress: {
      line1: values['residentialAddress.line1'].trim(),
      city: values['residentialAddress.city'].trim(),
      state: values['residentialAddress.state'],
    },
    idType: values.idType,
    idNumber: values.idNumber.trim(),
    idExpiry: partsToDate(values.idExpiry),
  };
}
