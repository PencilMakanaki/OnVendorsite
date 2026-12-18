import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = 1 + IV_BYTES + TAG_BYTES;
const STORAGE_KEY_PATTERN = /^[a-f0-9]{32}$/;

// An absolute ceiling for the vault itself. Callers apply their own, smaller limits.
export const MAX_FILE_BYTES = 16 * 1024 * 1024;

export class VaultError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'VaultError';
    this.code = code;
  }
}

// Storage keys are random, never taken from a file name or from anything a person typed.
export function newStorageKey() {
  return randomBytes(16).toString('hex');
}

// An encrypted folder on disk (decision 94). A real provider replaces this at deployment
// without changing the callers: they only use put, get and delete.
export function createLocalVault({ dir, key }) {
  if (!dir || typeof dir !== 'string') throw new Error('createLocalVault needs a folder.');
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new Error('createLocalVault needs a 32-byte key.');
  }

  // The key must be 32 lowercase hex characters, so it can never name a path outside the vault.
  function pathFor(storageKey) {
    if (typeof storageKey !== 'string' || !STORAGE_KEY_PATTERN.test(storageKey)) {
      throw new VaultError('INVALID_KEY', 'That is not a valid storage key.');
    }
    return join(dir, storageKey.slice(0, 2), `${storageKey}.bin`);
  }

  return {
    name: 'local',

    async put(storageKey, data) {
      const target = pathFor(storageKey);
      if (!Buffer.isBuffer(data) || data.length === 0) {
        throw new VaultError('INVALID_DATA', 'A file to store must be a non-empty buffer.');
      }
      if (data.length > MAX_FILE_BYTES) {
        throw new VaultError('TOO_LARGE', 'That file is too large for the vault.');
      }

      const exists = await stat(target).then(
        () => true,
        () => false
      );
      if (exists) throw new VaultError('EXISTS', 'A file is already stored under that key.');

      // The storage key is bound in as authenticated data, so a file copied to another key
      // cannot be read.
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(Buffer.from(storageKey));
      const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
      const file = Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), encrypted]);

      // Written to a temporary name and renamed, so a crash never leaves half a file.
      await mkdir(dirname(target), { recursive: true });
      const temporary = `${target}.${randomBytes(6).toString('hex')}.tmp`;
      try {
        await writeFile(temporary, file, { flag: 'wx' });
        await rename(temporary, target);
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
      return { size: data.length };
    },

    async get(storageKey) {
      const target = pathFor(storageKey);
      let file;
      try {
        file = await readFile(target);
      } catch (error) {
        if (error.code === 'ENOENT') throw new VaultError('NOT_FOUND', 'No file under that key.');
        throw error;
      }
      if (file.length <= HEADER_BYTES || file[0] !== VERSION) {
        throw new VaultError('UNREADABLE', 'That file could not be read.');
      }

      try {
        const iv = file.subarray(1, 1 + IV_BYTES);
        const tag = file.subarray(1 + IV_BYTES, HEADER_BYTES);
        const decipher = createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAAD(Buffer.from(storageKey));
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(file.subarray(HEADER_BYTES)), decipher.final()]);
      } catch {
        throw new VaultError('UNREADABLE', 'That file could not be read.');
      }
    },

    // Returns true if a file was removed, false if there was none.
    async delete(storageKey) {
      const target = pathFor(storageKey);
      try {
        await unlink(target);
        return true;
      } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
      }
    },
  };
}