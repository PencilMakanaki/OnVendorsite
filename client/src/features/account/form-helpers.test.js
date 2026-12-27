import { describe, it, expect } from 'vitest';
import { formatWait, splitServerError, toSummary } from './form-helpers.js';

const IDS = ['email', 'phone'];

describe('form helpers', () => {
  it('words a wait time', () => {
    expect(formatWait(1)).toBe('1 second');
    expect(formatWait(45)).toBe('45 seconds');
    expect(formatWait(89)).toBe('89 seconds');
    expect(formatWait(90)).toBe('2 minutes');
    expect(formatWait(600)).toBe('10 minutes');
  });

  it('puts server messages on the fields the form has', () => {
    const { fields, general } = splitServerError(
      { code: 'VALIDATION_FAILED', message: 'Some fields need attention.', fields: { email: 'Bad email.' } },
      IDS
    );
    expect(fields).toEqual({ email: 'Bad email.' });
    expect(general).toBe('');
  });

  it('turns messages for unknown fields into a general message', () => {
    const { fields, general } = splitServerError(
      { fields: { _request: 'Request contains unexpected fields.' } },
      IDS
    );
    expect(fields).toEqual({});
    expect(general).toBe('Request contains unexpected fields.');
  });

  it('falls back to the error message, with the wait time when there is one', () => {
    const { general } = splitServerError(
      { code: 'RATE_LIMITED', message: 'Too many requests.', retryAfterSeconds: 45 },
      IDS
    );
    expect(general).toBe('Too many requests. Please try again in 45 seconds.');
    expect(splitServerError(undefined, IDS).general).toBe('Something went wrong. Please try again.');
  });

  it('lists summary items in page order and skips fields without a problem', () => {
    expect(toSummary({ phone: 'B', email: 'A' }, ['email', 'phone', 'code'])).toEqual([
      { id: 'email', message: 'A' },
      { id: 'phone', message: 'B' },
    ]);
  });
});