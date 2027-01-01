export const EMPTY_DATE = { day: '', month: '', year: '' };

export function dateToParts(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  return match ? { day: match[3], month: match[2], year: match[1] } : EMPTY_DATE;
}

// An empty date gives '' (the server then clears it).
export function partsToDate({ day, month, year }) {
  const [d, m, y] = [day.trim(), month.trim(), year.trim()];
  if (!d && !m && !y) return '';
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

// The same rules as the server: a real date between 2000 and 2100.
export function dateProblem(parts) {
  const values = [parts.day, parts.month, parts.year].map((part) => part.trim());
  if (values.every((value) => !value)) return '';
  if (values.some((value) => !value)) return 'Enter the day, the month and the year';
  if (!values.every((value) => /^\d+$/.test(value)) || values[2].length !== 4) {
    return 'Enter the date in numbers, for example 31 12 2030';
  }
  const iso = partsToDate(parts);
  const date = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) {
    return 'That is not a real date';
  }
  const year = Number(values[2]);
  return year < 2000 || year > 2100 ? 'Enter a year between 2000 and 2100' : '';
}

// What the page says about a protected value that is already saved. The value itself never
// reaches the browser, only its last characters and not always those (decision 105).
export function providedHint(field, name) {
  if (!field?.provided) return '';
  const ending = field.masked?.replace(/^\*+/, '');
  return `Provided${ending ? `, ending ${ending}` : ''}. Leave this empty to keep it, or type the whole ${name} again to change it.`;
}
