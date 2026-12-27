import { describe, it, expect } from 'vitest';
import { safeReturnPath } from './safe-path.js';

describe('safeReturnPath', () => {
  it('keeps ordinary paths inside the site, with their query and hash', () => {
    for (const path of ['/orders', '/orders?page=2', '/orders#top', '/loginfoo']) {
      expect(safeReturnPath(path), path).toBe(path);
    }
  });

  it('falls back when the value is not a path at all', () => {
    for (const value of [undefined, null, 42, {}, ['/orders'], '']) {
      expect(safeReturnPath(value)).toBe('/account');
    }
  });

  it('refuses addresses that leave the site', () => {
    for (const value of [
      'https://evil.example.com',
      '//evil.example.com',
      '/\\evil.example.com',
      'javascript:alert(1)',
      'evil.com',
    ]) {
      expect(safeReturnPath(value), value).toBe('/account');
    }
  });

  it('refuses control characters', () => {
    expect(safeReturnPath('/a\nb')).toBe('/account');
    expect(safeReturnPath('/a\tb')).toBe('/account');
  });

  it('never sends someone back to a sign-in page', () => {
    for (const value of ['/login', '/login/verify', '/register', '/verify-email?x=1', '/login#x']) {
      expect(safeReturnPath(value), value).toBe('/account');
    }
  });

  it('uses a given fallback, and refuses very long paths', () => {
    expect(safeReturnPath('https://evil.example.com', '/')).toBe('/');
    expect(safeReturnPath(`/${'a'.repeat(400)}`)).toBe('/account');
  });
});