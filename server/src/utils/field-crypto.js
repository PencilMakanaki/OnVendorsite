import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

const VERSION = 'f1';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MAX_LENGTH = 2000;

// The context ties an encrypted value to one record and field, so a value copied into
// another record or field cannot be read (decision 95). Example: field('application', id, 'bank').
export function fieldContext(model, recordId, fieldName) {
  return `${model}:${recordId}:${fieldName}`;
}

export function encryptField(plaintext, context) {
  if (typeof plaintext !== 'string' || plaintext.length === 0 || plaintext.length > MAX_LENGTH) {
    throw new Error('A field to encrypt must be text of 1 to 2000 characters.');
  }

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', env.dataEncryptionKey, iv);
  cipher.setAAD(Buffer.from(String(context)));

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return [
    VERSION,
    iv.toString('base64'),
    cipher.getAuthTag().toString('base64'),
    encrypted.toString('base64'),
  ].join(':');
}

// Throws if the value is malformed, was tampered with, or belongs to another context.
export function decryptField(stored, context) {
  const parts = typeof stored === 'string' ? stored.split(':') : [];
  if (parts.length !== 4 || parts[0] !== VERSION) throw new Error('Unreadable encrypted value.');

  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const data = Buffer.from(parts[3], 'base64');
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new Error('Unreadable encrypted value.');
  }

  const decipher = createDecipheriv('aes-256-gcm', env.dataEncryptionKey, iv);
  decipher.setAAD(Buffer.from(String(context)));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

// What a reviewer sees by default: the last few characters only, and nothing of a short
// value. The mask has a fixed length, so it does not reveal how long the value is.
export function maskValue(value, visible = 4) {
  const text = typeof value === 'string' ? value : '';
  if (text.length < visible * 2) return '****';
  return `****${text.slice(-visible)}`;
}