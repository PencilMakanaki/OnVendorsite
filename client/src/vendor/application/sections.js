// The sections in order. The first four are forms, and the last is the file uploads.
export const SECTIONS = [
  { key: 'personal', title: 'Personal details' },
  { key: 'business', title: 'Business details' },
  { key: 'bank', title: 'Bank details' },
  { key: 'guarantors', title: 'Guarantors' },
  { key: 'documents', title: 'Documents' },
];

export const LIST_PATH = '/application';
export const SEND_PATH = `${LIST_PATH}/send`;
export const WITHDRAW_PATH = `${LIST_PATH}/withdraw`;
export const sectionPath = (key) => `${LIST_PATH}/${key}`;
export const sectionTitle = (key) => SECTIONS.find((section) => section.key === key)?.title;

// The next section, or the list after the last one.
export function pathAfter(key) {
  const index = SECTIONS.findIndex((section) => section.key === key);
  const next = SECTIONS[index + 1];
  return next ? sectionPath(next.key) : LIST_PATH;
}

// True when anything at all was saved. Whether it is complete is a later step (6.5e).
export function hasDetails(value) {
  if (value === null || value === undefined || value === '') return false;
  if (typeof value !== 'object') return true;
  if ('provided' in value) return value.provided;
  return Object.values(value).some(hasDetails);
}
