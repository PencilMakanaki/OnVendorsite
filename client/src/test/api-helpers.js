import { vi } from 'vitest';
import { createApiClient } from '../services/api-client.js';

// A minimal stand-in for a fetch response.
export function reply(status, body, headers = {}) {
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => lower[name.toLowerCase()] ?? null },
    json: async () => body,
  };
}

export const ok = (data = {}) => reply(200, { success: true, data });

export const fail = (status, code, extra = {}) =>
  reply(status, { success: false, error: { code, message: `${code} message`, ...extra } });

export function makeClient(handler, options = {}) {
  const fetchImpl = vi.fn(handler);
  const client = createApiClient({
    baseUrl: 'http://api.test/api/v1',
    fetchImpl,
    retryDelayMs: 0,
    ...options,
  });
  return { client, fetchImpl };
}

export const pathsOf = (fetchImpl) =>
  fetchImpl.mock.calls.map(([url]) => url.replace('http://api.test/api/v1', ''));

export const headersOf = (fetchImpl, index) => fetchImpl.mock.calls[index][1].headers;