import { createHmac } from 'node:crypto';
import { env } from '../../config/env.js';
import { MIN_FILE_BYTES } from './document.constants.js';

const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// Looks only at the first bytes: it never parses, repairs or runs the file (decision 112).
// The claimed type and any file name are ignored. Returns 'jpeg', 'png', 'pdf' or null.
export function detectFileFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < MIN_FILE_BYTES) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff && buffer[3] >= 0xc0 && buffer[3] !== 0xff) {
    return 'jpeg';
  }
  if (PNG_START.every((byte, index) => buffer[index] === byte) && buffer.toString('latin1', 12, 16) === 'IHDR') {
    return 'png';
  }
  if (buffer.toString('latin1', 0, 5) === '%PDF-') return 'pdf';
  return null;
}

// A keyed hash of the contents, used to spot one file filed as two documents. It cannot be
// worked out without the server's secret.
export function hashContent(buffer) {
  return createHmac('sha256', env.codeHmacSecret).update('document:').update(buffer).digest('hex');
}