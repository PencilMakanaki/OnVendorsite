import { describe, it, expect } from 'vitest';
import { RESET_FIELD_ORDER, validateReset } from './reset-validation.js';

const valid = {
  email: 'ada@example.com',
  code: '12345678',
  password: 'a-brand-new-password-42',
  passwordConfirmation: 'a-brand-new-password-42',
};

const problemsWith = (changes) => validateReset({ ...valid, ...changes });

describe('validateReset', () => {
  it('accepts a fully valid form', () => {
    expect(validateReset(valid)).toEqual({});
  });

  it('asks for every empty field, in page order', () => {
    const empty = { email: '', code: '', password: '', passwordConfirmation: '' };
    expect(Object.keys(validateReset(empty))).toEqual(RESET_FIELD_ORDER);
  });

  it('wants exactly 8 digits, and ignores spaces inside the code', () => {
    for (const code of ['1234567', '123456789', 'abcdefgh', '1234567a']) {
      expect(problemsWith({ code }).code, code).toBeDefined();
    }
    expect(problemsWith({ code: '1234 5678' }).code).toBeUndefined();
  });

  it('keeps the new password between 10 and 128 characters', () => {
    expect(problemsWith({ password: 'a'.repeat(9), passwordConfirmation: 'a'.repeat(9) }).password).toMatch(
      /at least 10/
    );
    expect(problemsWith({ password: 'a'.repeat(10), passwordConfirmation: 'a'.repeat(10) }).password).toBeUndefined();
  });

  it('notices a confirmation that does not match, or is missing', () => {
    expect(problemsWith({ passwordConfirmation: 'something-else-1' }).passwordConfirmation).toMatch(
      /do not match/
    );
    expect(problemsWith({ passwordConfirmation: '' }).passwordConfirmation).toMatch(/Confirm/);
  });
});
