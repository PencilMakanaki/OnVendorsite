import { describe, it, expect } from 'vitest';
import { makeClient, reply, fail } from '../test/api-helpers.js';

describe('answers', () => {
  it('returns the server error with its code and field messages', async () => {
    const { client } = makeClient(async () =>
      fail(400, 'VALIDATION_FAILED', { fields: { email: 'Enter your email address' } })
    );
    const result = await client.post('/auth/register', {}, { authenticated: false });

    expect(result.ok).toBe(false);
    expect(result.status).toBe(400);
    expect(result.error.code).toBe('VALIDATION_FAILED');
    expect(result.error.fields).toEqual({ email: 'Enter your email address' });
  });

  it('reads the wait time from the body, or else from the Retry-After header', async () => {
    let call = 0;
    const { client } = makeClient(async () => {
      call += 1;
      if (call === 1) return fail(429, 'TOO_MANY_ATTEMPTS', { retryAfterSeconds: 12 });
      return reply(
        429,
        { success: false, error: { code: 'RATE_LIMITED', message: 'Slow down.' } },
        { 'Retry-After': '30' }
      );
    });

    const first = await client.post('/auth/login', {}, { authenticated: false });
    expect(first.status).toBe(429);
    expect(first.error.retryAfterSeconds).toBe(12);

    const second = await client.post('/auth/login', {}, { authenticated: false });
    expect(second.error.retryAfterSeconds).toBe(30);
  });

  it('gives a plain error when the answer is not JSON', async () => {
    const { client } = makeClient(async () => ({
      ok: false,
      status: 502,
      headers: { get: () => null },
      json: async () => {
        throw new Error('not json');
      },
    }));
    const result = await client.get('/health');

    expect(result.ok).toBe(false);
    expect(result.status).toBe(502);
    expect(result.error.code).toBe('UNEXPECTED');
  });

  it('reports a network failure without throwing', async () => {
    const { client } = makeClient(async () => {
      throw new TypeError('Failed to fetch');
    });
    const result = await client.get('/health');

    expect(result).toMatchObject({ ok: false, status: 0, error: { code: 'NETWORK' } });
  });

  it('reports a timeout without throwing', async () => {
    const { client } = makeClient(
      (url, init) =>
        new Promise((resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
          );
        }),
      { timeoutMs: 20 }
    );
    const result = await client.get('/health');

    expect(result).toMatchObject({ ok: false, status: 0, error: { code: 'TIMEOUT' } });
  });
});