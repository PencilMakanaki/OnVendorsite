import { describe, it, expect } from 'vitest';
import { generateToken, hashToken, csrfTokenFor, csrfMatches } from './tokens.js';

describe('tokens', () => {
  it('generates long, unique, URL-safe tokens', () => {
    const tokens = new Set(Array.from({ length: 100 }, () => generateToken()));
    expect(tokens.size).toBe(100);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('hashes to a stable 64-character value that differs per input', () => {
    expect(hashToken('abc')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken('abc')).toBe(hashToken('abc'));
    expect(hashToken('abc')).not.toBe(hashToken('abd'));
  });

  it('derives a stable CSRF token per session and a different one for each session', () => {
    const first = csrfTokenFor('session-a');
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(csrfTokenFor('session-a')).toBe(first);
    expect(csrfTokenFor('session-b')).not.toBe(first);
  });

  it('accepts only the exact CSRF token for the right session', () => {
    const token = csrfTokenFor('s1');
    expect(csrfMatches('s1', token)).toBe(true);
    expect(csrfMatches('s2', token)).toBe(false);
    expect(csrfMatches('s1', token.slice(1))).toBe(false);
    expect(csrfMatches('s1', undefined)).toBe(false);
    expect(csrfMatches('s1', 123)).toBe(false);
    expect(csrfMatches('s1', 'x'.repeat(500))).toBe(false);
  });
});