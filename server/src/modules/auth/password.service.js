import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

// The async version runs in Node's background thread pool, so a login does not
// freeze the rest of the server while the hash is calculated.
const argon2Async = promisify(argon2);

export const PASSWORD_LIMITS = Object.freeze({ minLength: 10, maxLength: 128 });

// memory is in KiB, so 65536 means 64 MiB.
export const CURRENT_HASH_PARAMS = Object.freeze({
  memory: 65536,
  passes: 3,
  parallelism: 1,
  tagLength: 32,
});

const SALT_BYTES = 16;
const ARGON2_VERSION = 19;
const MAX_RAW_INPUT_LENGTH = 1024; // refuse absurdly large inputs before any work
const BOUNDS = Object.freeze({ maxMemory: 1048576, maxPasses: 10, maxParallelism: 16 });

const STORED_PATTERN =
  /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

export class PasswordPolicyError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PasswordPolicyError';
    this.code = 'PASSWORD_POLICY';
  }
}

function normalisePassword(password) {
  return password.normalize('NFKC');
}

function toBase64(buffer) {
  return buffer.toString('base64').replace(/=+$/, '');
}

export function validatePassword(password) {
  const { minLength, maxLength } = PASSWORD_LIMITS;

  if (typeof password !== 'string') {
    return { valid: false, reason: 'Password must be text.' };
  }
  if (password.length > MAX_RAW_INPUT_LENGTH) {
    return { valid: false, reason: `Password must be at most ${maxLength} characters.` };
  }

  const length = [...normalisePassword(password)].length;
  if (length < minLength) {
    return { valid: false, reason: `Password must be at least ${minLength} characters.` };
  }
  if (length > maxLength) {
    return { valid: false, reason: `Password must be at most ${maxLength} characters.` };
  }
  return { valid: true };
}

function derive(message, nonce, { memory, passes, parallelism, tagLength }) {
  return argon2Async('argon2id', { message, nonce, memory, passes, parallelism, tagLength });
}

export async function hashPasswordWithParams(password, params) {
  const check = validatePassword(password);
  if (!check.valid) throw new PasswordPolicyError(check.reason);

  const salt = randomBytes(SALT_BYTES);
  const hash = await derive(normalisePassword(password), salt, params);

  return (
    `$argon2id$v=${ARGON2_VERSION}$m=${params.memory},t=${params.passes},` +
    `p=${params.parallelism}$${toBase64(salt)}$${toBase64(hash)}`
  );
}

export function hashPassword(password) {
  return hashPasswordWithParams(password, CURRENT_HASH_PARAMS);
}

function parseStoredHash(stored) {
  if (typeof stored !== 'string') return null;
  const match = STORED_PATTERN.exec(stored);
  if (!match) return null;

  const memory = Number(match[1]);
  const passes = Number(match[2]);
  const parallelism = Number(match[3]);
  const salt = Buffer.from(match[4], 'base64');
  const hash = Buffer.from(match[5], 'base64');

  const sane =
    parallelism >= 1 && parallelism <= BOUNDS.maxParallelism &&
    passes >= 1 && passes <= BOUNDS.maxPasses &&
    memory >= 8 * parallelism && memory <= BOUNDS.maxMemory &&
    salt.length >= 8 &&
    hash.length >= 16 && hash.length <= 64;

  if (!sane) return null;
  return { memory, passes, parallelism, tagLength: hash.length, salt, hash };
}

// Returns true or false. It never throws for bad input.
export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > MAX_RAW_INPUT_LENGTH) return false;

  const parsed = parseStoredHash(stored);
  if (!parsed) return false;

  const normalised = normalisePassword(password);
  if ([...normalised].length > PASSWORD_LIMITS.maxLength) return false;

  try {
    const actual = await derive(normalised, parsed.salt, parsed);
    return actual.length === parsed.hash.length && timingSafeEqual(actual, parsed.hash);
  } catch {
    return false;
  }
}

// True when a stored hash was made with settings different from the current ones.
// Call it only after a successful verifyPassword, then re-hash and save.
export function needsRehash(stored) {
  const parsed = parseStoredHash(stored);
  if (!parsed) return true;
  const current = CURRENT_HASH_PARAMS;
  return (
    parsed.memory !== current.memory ||
    parsed.passes !== current.passes ||
    parsed.parallelism !== current.parallelism ||
    parsed.tagLength !== current.tagLength
  );
}