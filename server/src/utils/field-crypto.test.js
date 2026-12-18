import { describe, it, expect } from 'vitest';
import { decryptField, encryptField, fieldContext, maskValue } from './field-crypto.js';

const CONTEXT = fieldContext('application', '665f0c2e9d1a2b3c4d5e6f70', 'bankAccount');

describe('field encryption', () => {
  it('gives back the original text, including accents and emoji', () => {
    for (const text of ['0123456789', 'Chukwuemeka Nwosu-Ékwé', '12 Ade Street 😀']) {
      expect(decryptField(encryptField(text, CONTEXT), CONTEXT)).toBe(text);
    }
  });

  it('never shows the original in the stored value', () => {
    const stored = encryptField('0123456789', CONTEXT);
    expect(stored.startsWith('f1:')).toBe(true);
    expect(stored).not.toContain('0123456789');
  });

  it('gives a different stored value each time for the same text', () => {
    expect(encryptField('0123456789', CONTEXT)).not.toBe(encryptField('0123456789', CONTEXT));
  });

  it('refuses to decrypt for another record or another field', () => {
    const stored = encryptField('0123456789', CONTEXT);
    expect(() => decryptField(stored, fieldContext('application', 'other-id', 'bankAccount'))).toThrow();
    expect(() => decryptField(stored, fieldContext('application', '665f0c2e9d1a2b3c4d5e6f70', 'idNumber'))).toThrow();
  });

  it('detects tampering with the encrypted data', () => {
    const [version, iv, tag, data] = encryptField('0123456789', CONTEXT).split(':');
    const bytes = Buffer.from(data, 'base64');
    bytes[0] ^= 1;
    const tampered = [version, iv, tag, bytes.toString('base64')].join(':');
    expect(() => decryptField(tampered, CONTEXT)).toThrow();
  });

  it('rejects malformed stored values', () => {
    const bad = ['', 'plain', 'f1:a:b', 'f2:AAAA:AAAA:AAAA', 'f1:AAAA:AAAA:AAAA', null, undefined, 42];
    for (const value of bad) expect(() => decryptField(value, CONTEXT)).toThrow();
  });

  it('refuses to encrypt empty, non-text or very long values', () => {
    for (const value of ['', null, undefined, 42, {}, 'x'.repeat(2001)]) {
      expect(() => encryptField(value, CONTEXT)).toThrow();
    }
  });

  it('names a record and field in its context', () => {
    expect(fieldContext('application', 'abc', 'idNumber')).toBe('application:abc:idNumber');
  });

  it('masks all but the last four characters, with a fixed length', () => {
    expect(maskValue('0123456789')).toBe('****6789');
    expect(maskValue('9876543210')).toBe('****3210');
    expect(maskValue('1234567')).toBe('****');
    expect(maskValue('')).toBe('****');
    expect(maskValue(undefined)).toBe('****');
    expect(maskValue('0123456789').length).toBe(maskValue('01234567890123456789').length);
  });
});