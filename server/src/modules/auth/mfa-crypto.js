import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

// "context" is bound into the encrypted value (here, the owner's user id), so a
// stored secret cannot be moved to another account.
export function encryptSecret(plaintext, context) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', env.mfaEncryptionKey, iv);
  cipher.setAAD(Buffer.from(String(context)));

  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    VERSION,
    iv.toString('base64'),
    tag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':');
}

// Throws if the value is malformed, was tampered with, or belongs to another context.
export function decryptSecret(stored, context) {
  const parts = typeof stored === 'string' ? stored.split(':') : [];
  if (parts.length !== 4 || parts[0] !== VERSION) throw new Error('Unreadable encrypted value.');

  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const data = Buffer.from(parts[3], 'base64');
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new Error('Unreadable encrypted value.');
  }

  const decipher = createDecipheriv('aes-256-gcm', env.mfaEncryptionKey, iv);
  decipher.setAAD(Buffer.from(String(context)));
  decipher.setAuthTag(tag);

  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}