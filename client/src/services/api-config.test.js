import { describe, it, expect } from 'vitest';
import { resolveApiBase } from './api-config.js';

describe('resolveApiBase', () => {
  it('uses the configured address and drops a trailing slash', () => {
    expect(resolveApiBase({ VITE_API_URL: 'https://api.example.com/', DEV: false })).toBe(
      'https://api.example.com'
    );
    expect(resolveApiBase({ VITE_API_URL: ' http://localhost:4000 ', DEV: true })).toBe(
      'http://localhost:4000'
    );
  });

  it('falls back to localhost in development', () => {
    expect(resolveApiBase({ DEV: true })).toBe('http://localhost:4000');
    expect(resolveApiBase({ VITE_API_URL: '', DEV: true })).toBe('http://localhost:4000');
  });

  it('refuses to guess in production', () => {
    expect(() => resolveApiBase({ DEV: false })).toThrow(/VITE_API_URL/);
    expect(() => resolveApiBase({ VITE_API_URL: '  ', DEV: false })).toThrow(/VITE_API_URL/);
  });

  it('rejects values that are not an http or https origin', () => {
    for (const value of ['not a url', 'ftp://files.example.com', 'https://api.example.com/path']) {
      expect(() => resolveApiBase({ VITE_API_URL: value, DEV: true })).toThrow(/VITE_API_URL/);
    }
  });

  it('requires https outside development', () => {
    expect(() => resolveApiBase({ VITE_API_URL: 'http://api.example.com', DEV: false })).toThrow(
      /https/
    );
    expect(resolveApiBase({ VITE_API_URL: 'https://api.example.com', DEV: false })).toBe(
      'https://api.example.com'
    );
  });
});