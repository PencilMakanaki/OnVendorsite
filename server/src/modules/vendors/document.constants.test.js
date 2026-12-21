import { describe, it, expect } from 'vitest';
import {
  CONTENT_TYPES,
  DOCUMENT_KINDS,
  KIND_NAMES,
  MAX_TOTAL_FILES,
  kindOfSlot,
  slotsFor,
} from './document.constants.js';

describe('document rules', () => {
  it('allow ten files in all, which is the sum of the kinds', () => {
    const total = KIND_NAMES.reduce((sum, kind) => sum + DOCUMENT_KINDS[kind].max, 0);
    expect(total).toBe(MAX_TOTAL_FILES);
    expect(KIND_NAMES).toEqual(['passport_photo', 'cv', 'government_id', 'cac_certificate', 'business_photo']);
  });

  it('need at least one of every kind, never more than the maximum', () => {
    for (const kind of KIND_NAMES) {
      const rule = DOCUMENT_KINDS[kind];
      expect(rule.required, kind).toBe(1);
      expect(rule.required).toBeLessThanOrEqual(rule.max);
    }
  });

  it('accept the formats the owner approved for each kind', () => {
    expect(DOCUMENT_KINDS.passport_photo.formats).toEqual(['jpeg', 'png']);
    expect(DOCUMENT_KINDS.cv.formats).toEqual(['pdf']);
    expect(DOCUMENT_KINDS.government_id.formats).toEqual(['jpeg', 'png', 'pdf']);
    expect(DOCUMENT_KINDS.cac_certificate.formats).toEqual(['jpeg', 'png', 'pdf']);
    expect(DOCUMENT_KINDS.business_photo.formats).toEqual(['jpeg', 'png']);
    expect(CONTENT_TYPES).toEqual({ jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' });
  });

  it('give single-file kinds one slot and multi-file kinds numbered slots', () => {
    expect(slotsFor('cv')).toEqual(['cv']);
    expect(slotsFor('government_id')).toEqual(['government_id:1', 'government_id:2']);
    expect(slotsFor('business_photo')).toEqual([
      'business_photo:1',
      'business_photo:2',
      'business_photo:3',
      'business_photo:4',
      'business_photo:5',
    ]);
  });

  it('refuse an unknown kind, and name the kind of a slot', () => {
    expect(() => slotsFor('selfie')).toThrow(/Unknown document kind/);
    expect(kindOfSlot('business_photo:3')).toBe('business_photo');
    expect(kindOfSlot('cv')).toBe('cv');
  });
});