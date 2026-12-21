// Sizes in bytes (decisions 110 and 112).
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MIN_FILE_BYTES = 64;
export const MAX_TOTAL_FILES = 10;

// "max" is how many files of that kind are allowed, "required" is how many are needed to submit.
export const DOCUMENT_KINDS = Object.freeze({
  passport_photo: { label: 'Passport photograph', formats: ['jpeg', 'png'], max: 1, required: 1 },
  cv: { label: 'CV', formats: ['pdf'], max: 1, required: 1 },
  government_id: { label: 'Government ID', formats: ['jpeg', 'png', 'pdf'], max: 2, required: 1 },
  cac_certificate: { label: 'CAC certificate', formats: ['jpeg', 'png', 'pdf'], max: 1, required: 1 },
  business_photo: { label: 'Business photograph', formats: ['jpeg', 'png'], max: 5, required: 1 },
});

export const KIND_NAMES = Object.freeze(Object.keys(DOCUMENT_KINDS));

export const CONTENT_TYPES = Object.freeze({
  jpeg: 'image/jpeg',
  png: 'image/png',
  pdf: 'application/pdf',
});

// A slot is one place for one file. Single-file kinds use the kind name, and multi-file kinds
// use kind:1, kind:2 and so on. A unique slot per application is what enforces the file
// counts and replacement (decision 113).
export function slotsFor(kind) {
  const rule = DOCUMENT_KINDS[kind];
  if (!rule) throw new Error(`Unknown document kind "${kind}".`);
  if (rule.max === 1) return [kind];
  return Array.from({ length: rule.max }, (_, index) => `${kind}:${index + 1}`);
}

export function kindOfSlot(slot) {
  return String(slot).split(':')[0];
}