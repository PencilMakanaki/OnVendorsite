const DEFAULT_TIMEOUT_MS = 15000;
// Only for sending files, which can take long on a slow connection (decision 141).
const DEFAULT_UPLOAD_TIMEOUT_MS = 120000;
const DEFAULT_RETRY_DELAY_MS = 400;

function parseRetryAfter(value) {
  const seconds = Number(value);
  return Number.isInteger(seconds) && seconds > 0 ? seconds : undefined;
}

function failureResult(status, error) {
  return { ok: false, status, error };
}

async function readResponse(response) {
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (response.ok && payload?.success === true) {
    return { ok: true, status: response.status, data: payload.data };
  }

  const error = {
    ...(payload?.error ?? { code: 'UNEXPECTED', message: 'Something went wrong. Please try again.' }),
  };
  const wait = error.retryAfterSeconds ?? parseRetryAfter(response.headers?.get?.('Retry-After'));
  if (wait) error.retryAfterSeconds = wait;
  return failureResult(response.status, error);
}

// Every call returns { ok: true, status, data } or { ok: false, status, error }.
// It never throws for HTTP errors, network failures or timeouts (decision 69).
export function createApiClient({
  baseUrl,
  portal = 'storefront',
  fetchImpl,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  uploadTimeoutMs = DEFAULT_UPLOAD_TIMEOUT_MS,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
}) {
  if (!baseUrl) throw new Error('createApiClient needs a baseUrl.');

  const doFetch = fetchImpl ?? ((...args) => globalThis.fetch(...args));
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Held in memory only. Nothing goes in localStorage or sessionStorage.
  let csrfToken = null;
  let refreshInFlight = null;
  const lostListeners = new Set();

  function rememberToken(data) {
    const token = data?.csrfToken ?? data?.session?.csrfToken;
    if (typeof token === 'string' && token) csrfToken = token;
  }

  function sessionLost() {
    csrfToken = null;
    for (const listener of lostListeners) listener();
  }

  // "file" means the body is a file, sent exactly as it is instead of as JSON.
  async function send(method, path, body, file = false) {
    const headers = { Accept: 'application/json', 'X-Portal': portal };
    if (body !== undefined) {
      headers['Content-Type'] = file ? 'application/octet-stream' : 'application/json';
    }
    if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), file ? uploadTimeoutMs : timeoutMs);
    try {
      const response = await doFetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined || file ? body : JSON.stringify(body),
        credentials: 'include',
        signal: controller.signal,
      });
      const result = await readResponse(response);
      if (result.ok) rememberToken(result.data);
      return result;
    } catch (error) {
      if (error?.name === 'AbortError') {
        return failureResult(0, {
          code: 'TIMEOUT',
          message: 'The server took too long to answer. Please try again.',
        });
      }
      return failureResult(0, {
        code: 'NETWORK',
        message: 'We could not reach the server. Check your connection and try again.',
      });
    } finally {
      clearTimeout(timer);
    }
  }

  // Calls that happen at the same moment share one refresh, so they do not race
  // each other and trip the server's reuse detection.
  function refreshSession() {
    refreshInFlight ??= send('POST', '/auth/refresh').finally(() => {
      refreshInFlight = null;
    });
    return refreshInFlight;
  }

  async function request(method, path, body, { authenticated = true, file = false } = {}) {
    let result = await send(method, path, body, file);

    if (authenticated && result.status === 401) {
      const refreshed = await refreshSession();

      if (refreshed.ok || refreshed.status === 409) {
        // On a 409 another tab just refreshed, so the new cookies are already here.
        if (!refreshed.ok) await sleep(retryDelayMs);
        result = await send(method, path, body, file);
        if (result.status === 401) sessionLost();
      } else if (refreshed.status === 401) {
        sessionLost();
      }
      // Any other refresh failure (no network, a lock) must not sign anyone out.
    }
    return result;
  }

  return {
    get: (path, options) => request('GET', path, undefined, options),
    post: (path, body, options) => request('POST', path, body, options),
    upload: (path, file) => request('POST', path, file, { file: true }),
    clearSession() {
      csrfToken = null;
    },
    onSessionLost(listener) {
      lostListeners.add(listener);
      return () => lostListeners.delete(listener);
    },
  };
}