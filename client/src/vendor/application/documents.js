export const DOCUMENTS_PATH = '/vendor/application/documents';
export const loadDocuments = (api) => api.get(DOCUMENTS_PATH);

const MEGABYTE = 1024 * 1024;
// The same limits as the server, which has the last word (decision 110).
export const MAX_FILE_BYTES = 8 * MEGABYTE;
const MIN_FILE_BYTES = 64;

const MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };
const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const HEIC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'];

export const acceptFor = ({ formats }) => formats.map((format) => MIME[format]).join(',');

export function formatNames({ formats }) {
  const names = formats.map((format) => format.toUpperCase());
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;
}

export function formatSize(bytes) {
  return bytes >= MEGABYTE
    ? `${(bytes / MEGABYTE).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatTime(iso) {
  return new Date(iso).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' });
}

// Counts kinds, not files: two photos of an ID are still one required document.
export function requiredProgress({ requirements }) {
  const needed = requirements.filter(({ required }) => required > 0);
  const done = needed.filter(({ uploaded, required }) => uploaded >= required);
  return `${done.length} of ${needed.length} required documents uploaded`;
}

// Looks at the first bytes, like the server, and never at the file name.
function detectFormat(bytes) {
  const text = String.fromCharCode(...bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (PNG_START.every((byte, index) => bytes[index] === byte)) return 'png';
  if (text.startsWith('%PDF-')) return 'pdf';
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return 'webp';
  if (text.slice(4, 8) === 'ftyp' && HEIC_BRANDS.includes(text.slice(8, 12))) return 'heic';
  return null;
}

// A message, or '' when the file looks fine. It runs before sending, so a wrong file does
// not use up mobile data.
export async function fileProblem(file, rule) {
  if (!file) return 'Choose a file first';
  if (file.size > MAX_FILE_BYTES) {
    return `That file is ${formatSize(file.size)}. A file can be at most ${formatSize(MAX_FILE_BYTES)}`;
  }

  let bytes;
  try {
    bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  } catch {
    return 'We could not read that file. Choose it again';
  }
  const format = detectFormat(bytes);
  if (format === 'heic') {
    return 'That is a HEIC photo, which we cannot accept. Set your camera to its most compatible setting and take it again, or send a screenshot of the photo';
  }
  if (!rule.formats.includes(format) || file.size < MIN_FILE_BYTES) {
    return `${rule.label} must be a ${formatNames(rule)} file`;
  }
  return '';
}
