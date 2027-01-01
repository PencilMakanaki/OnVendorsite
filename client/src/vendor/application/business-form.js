export const BUSINESS_FIELDS = [
  'businessName',
  'registrationType',
  'cacNumber',
  'tin',
  'categorySlug',
  'businessAddress.line1',
  'businessAddress.city',
  'businessAddress.state',
  'gps.latitude',
  'gps.longitude',
];

export const REGISTRATION_TYPE_OPTIONS = [
  { value: 'business_name', label: 'Business name' },
  { value: 'limited_company', label: 'Limited company' },
  { value: 'partnership', label: 'Partnership' },
  { value: 'incorporated_trustees', label: 'Incorporated trustees' },
  { value: 'other', label: 'Other' },
];

const CAC_NUMBER = /^[A-Za-z0-9][A-Za-z0-9 /-]{1,28}[A-Za-z0-9]$/;
const TIN = /^[A-Za-z0-9][A-Za-z0-9-]{3,28}[A-Za-z0-9]$/;
const NUMBER = /^-?\d+(\.\d+)?$/;
const asText = (number) => (number === null || number === undefined ? '' : String(number));

export function businessValues({ business }) {
  return {
    businessName: business.businessName ?? '',
    registrationType: business.registrationType ?? '',
    cacNumber: business.cacNumber ?? '',
    tin: business.tin ?? '',
    categorySlug: business.categorySlug ?? '',
    'businessAddress.line1': business.businessAddress?.line1 ?? '',
    'businessAddress.city': business.businessAddress?.city ?? '',
    'businessAddress.state': business.businessAddress?.state ?? '',
    'gps.latitude': asText(business.gps?.latitude),
    'gps.longitude': asText(business.gps?.longitude),
  };
}

function coordinateProblem(text, name, limit) {
  if (!text) return `Enter the ${name} too, or clear both location boxes`;
  if (!NUMBER.test(text)) return `The ${name} must be a number with a full stop, for example 6.5`;
  return Math.abs(Number(text)) > limit ? `The ${name} must be between -${limit} and ${limit}` : '';
}

export function businessProblems(values) {
  const errors = {};
  const cacNumber = values.cacNumber.trim();
  if (cacNumber && !CAC_NUMBER.test(cacNumber)) {
    errors.cacNumber = 'The CAC number must be 3 to 30 letters, digits, spaces, hyphens or slashes';
  }
  const tin = values.tin.trim();
  if (tin && !TIN.test(tin)) errors.tin = 'The TIN must be 5 to 30 letters, digits or hyphens';

  const latitude = values['gps.latitude'].trim();
  const longitude = values['gps.longitude'].trim();
  if (latitude || longitude) {
    const latitudeProblem = coordinateProblem(latitude, 'latitude', 90);
    const longitudeProblem = coordinateProblem(longitude, 'longitude', 180);
    if (latitudeProblem) errors['gps.latitude'] = latitudeProblem;
    if (longitudeProblem) errors['gps.longitude'] = longitudeProblem;
  }
  return errors;
}

// The server takes both coordinates or no location at all, and wants them as numbers.
export function businessBody(values) {
  const latitude = values['gps.latitude'].trim();
  const longitude = values['gps.longitude'].trim();
  return {
    businessName: values.businessName.trim(),
    registrationType: values.registrationType,
    cacNumber: values.cacNumber.trim(),
    tin: values.tin.trim(),
    categorySlug: values.categorySlug,
    businessAddress: {
      line1: values['businessAddress.line1'].trim(),
      city: values['businessAddress.city'].trim(),
      state: values['businessAddress.state'],
    },
    ...(latitude && longitude
      ? { gps: { latitude: Number(latitude), longitude: Number(longitude) } }
      : {}),
  };
}
