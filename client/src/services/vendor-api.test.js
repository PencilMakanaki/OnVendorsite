import { describe, it, expect, vi, afterEach } from 'vitest';
import { vendorApi } from './vendor-api.js';
import { ok } from '../test/api-helpers.js';

afterEach(() => vi.unstubAllGlobals());

describe('the vendor API client', () => {
  it('tells the server that the request comes from the vendor portal', async () => {
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal('fetch', fetchMock);

    await vendorApi.get('/vendor/application');

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/vendor\/application$/);
    expect(options.headers['X-Portal']).toBe('vendor');
  });
});
