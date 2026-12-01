import { describe, it, expect } from 'vitest';
import { makeClient, ok, headersOf } from '../test/api-helpers.js';

describe('requests', () => {
  it('sends cookies, the portal header and no security token on a read', async () => {
    const { client, fetchImpl } = makeClient(async () => ok({ hello: 'world' }));

    const result = await client.get('/health');
    expect(result).toEqual({ ok: true, status: 200, data: { hello: 'world' } });

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://api.test/api/v1/health');
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('include');
    expect(init.headers['X-Portal']).toBe('storefront');
    expect(init.headers['X-CSRF-Token']).toBeUndefined();
    expect(init.body).toBeUndefined();
  });

  it('sends a JSON body with the right content type', async () => {
    const { client, fetchImpl } = makeClient(async () => ok());
    await client.post('/auth/register', { email: 'ada@example.com' });

    const init = fetchImpl.mock.calls[0][1];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"email":"ada@example.com"}');
    expect(init.headers['Content-Type']).toBe('application/json');
  });

  it('remembers the security token from a response and sends it on writes only', async () => {
    const { client, fetchImpl } = makeClient(async (url) =>
      url.endsWith('/auth/login') ? ok({ csrfToken: 'abc' }) : ok()
    );

    await client.post('/auth/login', { email: 'x' }, { authenticated: false });
    await client.get('/auth/session');
    await client.post('/auth/logout-all', {});

    expect(headersOf(fetchImpl, 0)['X-CSRF-Token']).toBeUndefined();
    expect(headersOf(fetchImpl, 1)['X-CSRF-Token']).toBeUndefined();
    expect(headersOf(fetchImpl, 2)['X-CSRF-Token']).toBe('abc');
  });

  it('also finds the security token inside a nested session', async () => {
    const { client, fetchImpl } = makeClient(async (url) =>
      url.endsWith('/mfa/enable') ? ok({ session: { csrfToken: 'nested' } }) : ok()
    );

    await client.post('/auth/mfa/enable', { code: '123456' });
    await client.post('/auth/mfa/disable', {});
    expect(headersOf(fetchImpl, 1)['X-CSRF-Token']).toBe('nested');
  });

  it('forgets the security token when the session is cleared', async () => {
    const { client, fetchImpl } = makeClient(async (url) =>
      url.endsWith('/auth/login') ? ok({ csrfToken: 'abc' }) : ok()
    );

    await client.post('/auth/login', {}, { authenticated: false });
    client.clearSession();
    await client.post('/auth/logout-all', {});
    expect(headersOf(fetchImpl, 1)['X-CSRF-Token']).toBeUndefined();
  });

  it('keeps nothing in browser storage', async () => {
    const { client } = makeClient(async () => ok({ csrfToken: 'secret-token' }));
    await client.post('/auth/login', {}, { authenticated: false });
    await client.get('/auth/session');

    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});