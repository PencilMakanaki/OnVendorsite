import { describe, it, expect, vi, afterEach } from 'vitest';
import { fail, headersOf, makeClient, ok, pathsOf } from '../test/api-helpers.js';
import { testFile } from '../test/files.js';

afterEach(() => vi.useRealTimers());

describe('uploading a file', () => {
  it('sends the file itself, as plain bytes, with the security token', async () => {
    const { client, fetchImpl } = makeClient(async () => ok({ csrfToken: 'abc' }));
    await client.get('/auth/session');
    const file = testFile('pdf');
    await client.upload('/files/cv', file);

    const init = fetchImpl.mock.calls[1][1];
    expect(init.method).toBe('POST');
    expect(init.body).toBe(file);
    expect(headersOf(fetchImpl, 1)['Content-Type']).toBe('application/octet-stream');
    expect(headersOf(fetchImpl, 1)['X-CSRF-Token']).toBe('abc');
  });

  it('renews an expired login and sends the same file again', async () => {
    let uploads = 0;
    const { client, fetchImpl } = makeClient(async (url) => {
      if (url.endsWith('/auth/refresh')) return ok({ csrfToken: 'new' });
      uploads += 1;
      return uploads === 1 ? fail(401, 'UNAUTHENTICATED') : ok({ stored: true });
    });
    const file = testFile('pdf');
    const result = await client.upload('/files/cv', file);

    expect(result.data).toEqual({ stored: true });
    expect(pathsOf(fetchImpl)).toEqual(['/files/cv', '/auth/refresh', '/files/cv']);
    expect(fetchImpl.mock.calls[2][1].body).toBe(file);
    expect(headersOf(fetchImpl, 2)['Content-Type']).toBe('application/octet-stream');
  });

  it('waits 2 minutes for a file, and still 15 seconds for everything else', async () => {
    vi.useFakeTimers();
    const { client } = makeClient(
      (url, { signal }) =>
        new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')));
        })
    );
    const settled = [];
    client.post('/slow', {}).then(({ error }) => settled.push(`post ${error.code}`));
    client.upload('/files/cv', testFile('pdf')).then(({ error }) => settled.push(`upload ${error.code}`));

    await vi.advanceTimersByTimeAsync(15000);
    expect(settled).toEqual(['post TIMEOUT']);
    await vi.advanceTimersByTimeAsync(104999);
    expect(settled).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toEqual(['post TIMEOUT', 'upload TIMEOUT']);
  });
});
