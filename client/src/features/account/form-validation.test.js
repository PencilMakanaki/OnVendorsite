import { describe, it, expect } from 'vitest';
import {
  REGISTER_FIELD_ORDER,
  validateRegistration,
  validateVerification,
} from './form-validation.js';

const valid = {
  firstName: 'Ada',
  lastName: 'Obi',
  email: 'ada@example.com',
  phone: '08031234567',
  password: 'a-long-test-password',
  passwordConfirmation: 'a-long-test-password',
  acceptTerms: true,
  acceptPrivacy: true,
};

const problemsWith = (changes) => validateRegistration({ ...valid, ...changes });

describe('validateRegistration', () => {
  it('accepts a fully valid form', () => {
    expect(validateRegistration(valid)).toEqual({});
  });

  it('asks for every empty field, in page order', () => {
    const empty = {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      password: '',
      passwordConfirmation: '',
      acceptTerms: false,
      acceptPrivacy: false,
    };
    expect(Object.keys(validateRegistration(empty))).toEqual(REGISTER_FIELD_ORDER);
  });

  it('checks the email format', () => {
    expect(problemsWith({ email: 'not-an-email' }).email).toMatch(/right format/);
    expect(problemsWith({ email: '  ada@example.com  ' }).email).toBeUndefined();
  });

  it('accepts Nigerian and international phone numbers', () => {
    for (const phone of ['08031234567', '0803 123 4567', '+2348031234567', '+2340803 123 4567', '+14155552671']) {
      expect(problemsWith({ phone }).phone, phone).toBeUndefined();
    }
  });

  it('rejects other phone numbers', () => {
    for (const phone of ['8031234567', '0803123456', 'abc', '   ']) {
      expect(problemsWith({ phone }).phone, phone).toBeDefined();
    }
  });

  it('keeps the password between 10 and 128 characters', () => {
    expect(problemsWith({ password: 'a'.repeat(9), passwordConfirmation: 'a'.repeat(9) }).password).toMatch(
      /at least 10/
    );
    expect(problemsWith({ password: 'a'.repeat(10), passwordConfirmation: 'a'.repeat(10) }).password).toBeUndefined();
    expect(problemsWith({ password: 'a'.repeat(128), passwordConfirmation: 'a'.repeat(128) }).password).toBeUndefined();
    expect(problemsWith({ password: 'a'.repeat(129), passwordConfirmation: 'a'.repeat(129) }).password).toMatch(
      /at most 128/
    );
  });

  it('counts characters, not bytes', () => {
    const phrase = '😀'.repeat(10);
    expect(problemsWith({ password: phrase, passwordConfirmation: phrase }).password).toBeUndefined();
  });

  it('notices a confirmation that does not match', () => {
    expect(problemsWith({ passwordConfirmation: 'something-else-1' }).passwordConfirmation).toMatch(
      /do not match/
    );
  });

  it('needs both boxes ticked', () => {
    const result = problemsWith({ acceptTerms: false, acceptPrivacy: false });
    expect(result.acceptTerms).toMatch(/Terms/);
    expect(result.acceptPrivacy).toMatch(/Privacy/);
  });
});

describe('validateVerification', () => {
  it('accepts an email with a 6-digit code, even with a space in it', () => {
    expect(validateVerification({ email: 'ada@example.com', code: '123456' })).toEqual({});
    expect(validateVerification({ email: 'ada@example.com', code: '123 456' })).toEqual({});
  });

  it('rejects a bad email or a code that is not 6 digits', () => {
    expect(validateVerification({ email: '', code: '123456' }).email).toBeDefined();
    for (const code of ['12345', '1234567', 'abcdef', '']) {
      expect(validateVerification({ email: 'ada@example.com', code }).code, code).toBeDefined();
    }
  });
});
