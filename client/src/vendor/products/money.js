// Prices are whole kobo everywhere except in the box a person types in and on the screen.
// The server has its own copy of these two numbers, and both must change together.
const MIN_PRICE = 100;
const MAX_PRICE = 100_000_000_000;
const RANGE = 'Enter a price from ₦1 to ₦1,000,000,000';

// Reads "15,000", "₦15000.50" and the like, without ever calculating with fractions.
// Returns { kobo } (null for an empty box) or { problem }.
export function readPrice(text) {
  const typed = text.replace(/\s/g, '').replace(/^(₦|NGN|N)/i, '');
  if (!typed) return text.trim() ? { problem: RANGE } : { kobo: null };
  const match = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(typed);
  if (!match) return { problem: 'Enter the price in naira, for example 15,000 or 15000.50' };
  const kobo = Number(match[1].replaceAll(',', '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return kobo < MIN_PRICE || kobo > MAX_PRICE ? { problem: RANGE } : { kobo };
}

// For the box: 1500050 becomes "15,000.50", and 1500000 becomes "15,000".
export function priceText(kobo) {
  if (kobo === null) return '';
  const rest = kobo % 100;
  const naira = ((kobo - rest) / 100).toLocaleString('en');
  return rest === 0 ? naira : `${naira}.${String(rest).padStart(2, '0')}`;
}

export const formatPrice = (kobo) => `₦${priceText(kobo)}`;
