import { z } from 'zod';
import { ID_TYPES, REGISTRATION_TYPES } from './application.constants.js';
import { normalisePhone } from '../auth/phone.js';

// A blank value ("" or null) counts as not sent, so a form can send empty fields (decision 109).
export function stripBlanks(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    const clean = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === '__proto__') continue;
      const cleaned = stripBlanks(item);
      if (cleaned === null || cleaned === undefined) continue;
      if (typeof cleaned === 'string' && cleaned.trim() === '') continue;
      clean[key] = cleaned;
    }
    return clean;
  }
  return value;
}

const text = (label, max) =>
  z
    .string({ message: `${label} must be text.` })
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} is too long.`)
    .optional();

const address = z
  .strictObject({
    line1: text('Address line', 200),
    city: text('City', 100),
    state: text('State', 100),
  })
  .optional();

// Lengths and allowed characters only: the exact formats are not known here (decision 106).
const ID_NUMBER = /^[A-Za-z0-9][A-Za-z0-9 \/-]{2,38}[A-Za-z0-9]$/;
const CAC_NUMBER = /^[A-Za-z0-9][A-Za-z0-9 \/-]{1,28}[A-Za-z0-9]$/;
const TIN = /^[A-Za-z0-9][A-Za-z0-9-]{3,28}[A-Za-z0-9]$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function isRealDate(value) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    date.getUTCFullYear() >= 2000 &&
    date.getUTCFullYear() <= 2100
  );
}

const isoDate = z
  .string({ message: 'Enter a date like 2030-12-31.' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date like 2030-12-31.')
  .refine(isRealDate, 'That is not a real date.')
  .optional();

const personal = z.strictObject({
  residentialAddress: address,
  idType: z.enum(ID_TYPES, { message: 'Choose an ID type from the list.' }).optional(),
  idNumber: z
    .string({ message: 'The ID number must be text.' })
    .trim()
    .regex(ID_NUMBER, 'The ID number must be 4 to 40 letters, digits, spaces, hyphens or slashes.')
    .optional(),
  idExpiry: isoDate,
});

const business = z.strictObject({
  businessName: text('The business name', 150),
  cacNumber: z
    .string({ message: 'The CAC number must be text.' })
    .trim()
    .regex(CAC_NUMBER, 'The CAC number must be 3 to 30 letters, digits, spaces, hyphens or slashes.')
    .optional(),
  registrationType: z
    .enum(REGISTRATION_TYPES, { message: 'Choose a registration type from the list.' })
    .optional(),
  businessAddress: address,
  gps: z
    .strictObject({
      latitude: z.number({ message: 'Latitude must be a number.' }).min(-90, 'Latitude must be between -90 and 90.').max(90, 'Latitude must be between -90 and 90.'),
      longitude: z.number({ message: 'Longitude must be a number.' }).min(-180, 'Longitude must be between -180 and 180.').max(180, 'Longitude must be between -180 and 180.'),
    })
    .optional(),
  categorySlug: z
    .string({ message: 'Choose a category from the list.' })
    .trim()
    .max(80, 'Choose a category from the list.')
    .regex(SLUG, 'Choose a category from the list.')
    .optional(),
  tin: z
    .string({ message: 'The TIN must be text.' })
    .trim()
    .regex(TIN, 'The TIN must be 5 to 30 letters, digits or hyphens.')
    .optional(),
});

const bank = z.strictObject({
  bankName: text('The bank name', 100),
  accountName: text('The account name', 150),
  accountNumber: z
    .string({ message: 'A bank account number must be text.' })
    .trim()
    .regex(/^\d{10}$/, 'A bank account number is exactly 10 digits.')
    .optional(),
});

const guarantor = z
  .strictObject({
    name: text('The name', 150),
    phone: z
      .string({ message: 'The phone number must be text.' })
      .trim()
      .max(30, 'The phone number is too long.')
      .refine(
        (value) => normalisePhone(value) !== null,
        'Enter a Nigerian number like 08031234567, or a number that starts with + and the country code.'
      )
      .transform((value) => normalisePhone(value))
      .optional(),
    address: text('The address', 300),
  })
  .optional();

const guarantors = z.strictObject({ first: guarantor, second: guarantor });

export const SECTION_SCHEMAS = { personal, business, bank, guarantors };