// The four sections in order. "ready" turns true when the page exists (6.5c-2 adds the rest).
export const SECTIONS = [
  { key: 'personal', title: 'Personal details', ready: true },
  { key: 'business', title: 'Business details', ready: false },
  { key: 'bank', title: 'Bank details', ready: true },
  { key: 'guarantors', title: 'Guarantors', ready: false },
];

export const LIST_PATH = '/application';
export const sectionPath = (key) => `${LIST_PATH}/${key}`;
export const sectionTitle = (key) => SECTIONS.find((section) => section.key === key)?.title;

// The next section that can be filled in, or the list after the last one.
export function pathAfter(key) {
  const index = SECTIONS.findIndex((section) => section.key === key);
  const next = SECTIONS.slice(index + 1).find((section) => section.ready);
  return next ? sectionPath(next.key) : LIST_PATH;
}

// True when anything at all was saved. Whether it is complete is a later step (6.5e).
export function hasDetails(value) {
  if (value === null || value === undefined || value === '') return false;
  if (typeof value !== 'object') return true;
  if ('provided' in value) return value.provided;
  return Object.values(value).some(hasDetails);
}
