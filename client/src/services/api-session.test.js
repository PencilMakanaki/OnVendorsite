import { describe, it, expect, vi } from 'vitest';
import { makeClient, ok, fail, pathsOf, headersOf } from '../test/api-helpers.js';

describe('staying signed in', () => {
  it('refreshes once and repeats the call when a signed-in call gets 401', async () => {
    let calls = 0;
    const { client, fetchImpl } = makeClient(async (url) => {
      if (url.endsWith('/auth/refresh')) return ok({ csrfToken: 'fresh' });
      calls += 1;
      return calls === 1 ? fail(401, 'UNAUTHENTICATED') : ok({ done: true });
    });

    const result = await client.get('/auth/session');
    expect(result).toEqual({ ok: true, status: 200, data: { done: true } });
    expect(pathsOf(fetchImpl)).toEqual(['/auth/session', '/auth/refresh', '/auth/session']);

    await client.post('/auth/logout-all', {});
    expect(headersOf(fetchImpl, 3)['X-CSRF-Token']).toBe('fresh');
  });

  it('does not try to refresh after a 401 on login and similar calls', async () => {
    const { client, fetchImpl } = makeClient(async () => fail(401, 'INVALID_CREDENTIALS'));
    const result = await client.post('/auth/login', {}, { authenticated: false });

    expect(result.status).toBe(401);
    expect(pathsOf(fetchImpl)).toEqual(['/auth/login']);
  });

  it('signs the person out when the refresh itself is refused', async () => {
    const { client, fetchImpl } = makeClient(async () => fail(401, 'UNAUTHENTICATED'));
    const lost = vi.fn();
    client.onSessionLost(lost);

    const result = await client.get('/auth/session');
    expect(result.status).toBe(401);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(pathsOf(fetchImpl)).toEqual(['/auth/session', '/auth/refresh']);
  });

  it('waits and retries on a 409 without signing anyone out', async () => {
    let calls = 0;
    const { client, fetchImpl } = makeClient(async (url) => {
      if (url.endsWith('/auth/refresh')) return fail(409, 'REFRESH_RETRY');
      calls += 1;
      return calls === 1 ? fail(401, 'UNAUTHENTICATED') : ok({ done: true });
    });
    const lost = vi.fn();
    client.onSessionLost(lost);

    const result = await client.get('/auth/session');
    expect(result.ok).toBe(true);
    expect(lost).not.toHaveBeenCalled();
    expect(pathsOf(fetchImpl)).toEqual(['/auth/session', '/auth/refresh', '/auth/session']);
  });

  it('makes only one refresh when several calls fail at the same moment', async () => {
    let calls = 0;
    const { client, fetchImpl } = makeClient(async (url) => {
      if (url.endsWith('/auth/refresh')) return ok({ csrfToken: 'fresh' });
      calls += 1;
      return calls <= 2 ? fail(401, 'UNAUTHENTICATED') : ok({ done: true });
    });

    const [first, second] = await Promise.all([client.get('/a'), client.get('/b')]);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(pathsOf(fetchImpl).filter((path) => path === '/auth/refresh')).toHaveLength(1);
  });

  it('does not sign anyone out when the refresh fails for another reason', async () => {
    const { client } = makeClient(async (url) => {
      if (url.endsWith('/auth/refresh')) throw new TypeError('Failed to fetch');
      return fail(401, 'UNAUTHENTICATED');
    });
    const lost = vi.fn();
    client.onSessionLost(lost);

    const result = await client.get('/auth/session');
    expect(result.status).toBe(401);
    expect(lost).not.toHaveBeenCalled();
  });

  it('stops telling a listener once it has unsubscribed', async () => {
    const { client } = makeClient(async () => fail(401, 'UNAUTHENTICATED'));
    const lost = vi.fn();
    const stop = client.onSessionLost(lost);
    stop();

    await client.get('/auth/session');
    expect(lost).not.toHaveBeenCalled();
  });
});