import { describe, it, expect } from 'vitest';
import { firstFreeSlug, slugFromName } from './slug.js';
import { MAX_SLUG_LENGTH, SLUG_PATTERN } from './store.constants.js';

describe('slugFromName', () => {
  it('turns a business name into lowercase words joined by hyphens', () => {
    expect(slugFromName('Vee Stores')).toBe('vee-stores');
    expect(slugFromName("  Vee & Sons' Stores, Ltd. ")).toBe('vee-and-sons-stores-ltd');
    expect(slugFromName('24/7 Phones')).toBe('24-7-phones');
  });

  it('keeps the plain letters of Yoruba, Igbo and Hausa names', () => {
    expect(slugFromName('Ọlá Aṣọ Ẹ̀kọ́')).toBe('ola-aso-eko');
    expect(slugFromName('Ɗan Ƙasa Ɓera')).toBe('dan-kasa-bera');
  });

  it('falls back to "store" when no letters can be used', () => {
    for (const name of ['', '!!!', '商店', undefined]) expect(slugFromName(name)).toBe('store');
  });

  it('always fits the limit, even with a number added', () => {
    for (const name of ['a'.repeat(150), 'ab '.repeat(50), '&'.repeat(150)]) {
      const slug = slugFromName(name);
      expect(slug).toMatch(SLUG_PATTERN);
      expect(`${slug}-999999`.length).toBeLessThanOrEqual(MAX_SLUG_LENGTH);
    }
  });
});

describe('firstFreeSlug', () => {
  it('keeps a free name and otherwise takes the first free number from 2', () => {
    expect(firstFreeSlug('vee', [])).toBe('vee');
    expect(firstFreeSlug('vee', ['vee-2'])).toBe('vee');
    expect(firstFreeSlug('vee', ['vee'])).toBe('vee-2');
    expect(firstFreeSlug('vee', ['vee', 'vee-2', 'vee-4'])).toBe('vee-3');
  });
});
