import { describe, it, expect } from 'vitest';
import {
  hashPassword,
  hashPasswordWithParams,
  verifyPassword,
  needsRehash,
  validatePassword,
  PasswordPolicyError,
} from './password.service.js';

const GOOD_PASSWORD = 'correct-horse-battery';
const WEAKER_PARAMS = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };

describe('password hashing', () => {
  it('stores an argon2id PHC string with the current settings', async () => {
    const stored = await hashPassword(GOOD_PASSWORD);
    expect(stored.startsWith('$argon2id$v=19$m=65536,t=3,p=1$')).toBe(true);
    expect(stored).not.toContain(GOOD_PASSWORD);
  });

  it('produces a different stored value each time for the same password', async () => {
    const first = await hashPassword(GOOD_PASSWORD);
    const second = await hashPassword(GOOD_PASSWORD);
    expect(first).not.toBe(second);
  });

  it('accepts the right password and rejects a wrong one', async () => {
    const stored = await hashPassword(GOOD_PASSWORD);
    expect(await verifyPassword(GOOD_PASSWORD, stored)).toBe(true);
    expect(await verifyPassword('correct-horse-batterz', stored)).toBe(false);
  });

  it('treats composed and decomposed forms of the same text as equal', async () => {
    const composed = 'p\u00e4ssword-long';
    const decomposed = 'pa\u0308ssword-long';
    const stored = await hashPassword(composed);
    expect(await verifyPassword(decomposed, stored)).toBe(true);
  });

  it('rejects a tampered hash', async () => {
    const stored = await hashPassword(GOOD_PASSWORD);
    const parts = stored.split('$');
    const hashPart = parts[parts.length - 1];
    parts[parts.length - 1] = (hashPart[0] === 'A' ? 'B' : 'A') + hashPart.slice(1);
    expect(await verifyPassword(GOOD_PASSWORD, parts.join('$'))).toBe(false);
  });

  it('returns false for malformed stored values instead of throwing', async () => {
    const bad = [
      '',
      'plain-text-password',
      '$argon2id$garbage',
      '$argon2i$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      '$argon2id$v=19$m=99999999,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      null,
      undefined,
      12345,
    ];
    for (const value of bad) {
      expect(await verifyPassword(GOOD_PASSWORD, value)).toBe(false);
    }
  });

  it('returns false for an enormous input without doing the work', async () => {
    const stored = await hashPassword(GOOD_PASSWORD);
    expect(await verifyPassword('x'.repeat(5000), stored)).toBe(false);
  });

  it('still verifies hashes made with older, weaker settings', async () => {
    const stored = await hashPasswordWithParams(GOOD_PASSWORD, WEAKER_PARAMS);
    expect(await verifyPassword(GOOD_PASSWORD, stored)).toBe(true);
  });
});

describe('needsRehash', () => {
  it('is false for a hash made with the current settings', async () => {
    expect(needsRehash(await hashPassword(GOOD_PASSWORD))).toBe(false);
  });

  it('is true for a hash made with different settings', async () => {
    const stored = await hashPasswordWithParams(GOOD_PASSWORD, WEAKER_PARAMS);
    expect(needsRehash(stored)).toBe(true);
  });

  it('is true for an unreadable value', () => {
    expect(needsRehash('garbage')).toBe(true);
  });
});

describe('password rules', () => {
  it('accepts 10 and 128 characters and rejects 9 and 129', () => {
    expect(validatePassword('a'.repeat(10)).valid).toBe(true);
    expect(validatePassword('a'.repeat(128)).valid).toBe(true);
    expect(validatePassword('a'.repeat(9)).valid).toBe(false);
    expect(validatePassword('a'.repeat(129)).valid).toBe(false);
  });

  it('rejects values that are not text', () => {
    expect(validatePassword(undefined).valid).toBe(false);
    expect(validatePassword(1234567890).valid).toBe(false);
  });

  it('does not force symbols or capital letters', () => {
    expect(validatePassword('alllowercasebutlong').valid).toBe(true);
  });

  it('refuses to hash a password that breaks the rules', async () => {
    await expect(hashPassword('short')).rejects.toBeInstanceOf(PasswordPolicyError);
  });
});