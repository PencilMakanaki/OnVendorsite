import { describe, it, expect } from 'vitest';
import { encryptSecret, decryptSecret } from './mfa-crypto.js';

const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const OWNER = '6b08b1e1a063b6ab8143d486';

describe('MFA secret encryption', () => {
  it('gives back the original secret', () => {
    const stored = encryptSecret(SECRET, OWNER);
    expect(decryptSecret(stored, OWNER)).toBe(SECRET);
  });

  it('never shows the secret in the stored value', () => {
    const stored = encryptSecret(SECRET, OWNER);
    expect(stored.startsWith('v1:')).toBe(true);
    expect(stored).not.toContain(SECRET);
  });

  it('produces a different stored value each time for the same secret', () => {
    expect(encryptSecret(SECRET, OWNER)).not.toBe(encryptSecret(SECRET, OWNER));
  });

  it('refuses to decrypt for a different owner', () => {
    const stored = encryptSecret(SECRET, OWNER);
    expect(() => decryptSecret(stored, 'another-user-id')).toThrow();
  });

  it('detects tampering with the encrypted data', () => {
    const [version, iv, tag, data] = encryptSecret(SECRET, OWNER).split(':');
    const bytes = Buffer.from(data, 'base64');
    bytes[0] ^= 1;
    const tampered = [version, iv, tag, bytes.toString('base64')].join(':');
    expect(() => decryptSecret(tampered, OWNER)).toThrow();
  });

  it('rejects malformed stored values', () => {
    const bad = ['', 'plain', 'v1:a:b', 'v2:AAAA:AAAA:AAAA', 'v1:AAAA:AAAA:AAAA', null, undefined, 42];
    for (const value of bad) {
      expect(() => decryptSecret(value, OWNER)).toThrow();
    }
  });
});