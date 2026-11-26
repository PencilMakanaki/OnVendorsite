// Returns a phone number in international form, or null if it is not usable.
export function normalisePhone(input) {
  if (typeof input !== 'string') return null;

  let cleaned = input.trim().replace(/[\s\-().]/g, '');

  // People often write +2340803... with the local 0 left in.
  cleaned = cleaned.replace(/^\+2340/, '+234');

  // Nigerian local form: 0 followed by 10 digits.
  if (/^0\d{10}$/.test(cleaned)) return `+234${cleaned.slice(1)}`;

  // International form.
  if (/^\+[1-9]\d{6,14}$/.test(cleaned)) return cleaned;

  return null;
}