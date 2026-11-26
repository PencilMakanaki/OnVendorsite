import { describe, it, expect } from 'vitest';
import { normalisePhone } from './phone.js';

describe('normalisePhone', () => {
  it('converts Nigerian local numbers, ignoring spaces and dashes', () => {
    expect(normalisePhone('08031234567')).toBe('+2348031234567');
    expect(normalisePhone('0803 123 4567')).toBe('+2348031234567');
    expect(normalisePhone('0803-123-4567')).toBe('+2348031234567');
  });

  it('fixes +234 numbers written with the local 0 left in', () => {
    expect(normalisePhone('+2340803 123 4567')).toBe('+2348031234567');
  });

  it('accepts international numbers that start with +', () => {
    expect(normalisePhone('+2348031234567')).toBe('+2348031234567');
    expect(normalisePhone('+1 415 555 2671')).toBe('+14155552671');
  });

  it('rejects anything else', () => {
    expect(normalisePhone('8031234567')).toBeNull();
    expect(normalisePhone('0803123456')).toBeNull();
    expect(normalisePhone('abc')).toBeNull();
    expect(normalisePhone('+0123456789')).toBeNull();
    expect(normalisePhone('')).toBeNull();
    expect(normalisePhone(null)).toBeNull();
  });
});