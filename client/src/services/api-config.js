const DEVELOPMENT_DEFAULT = 'http://localhost:4000';

// "env" is import.meta.env. Passing it in keeps this easy to test.
export function resolveApiBase(env) {
  const configured = typeof env.VITE_API_URL === 'string' ? env.VITE_API_URL.trim() : '';

  if (!configured) {
    if (env.DEV) return DEVELOPMENT_DEFAULT;
    throw new Error('VITE_API_URL is not set, so the app does not know where the API is.');
  }

  const value = configured.replace(/\/+$/, '');
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`VITE_API_URL "${configured}" is not a valid address.`);
  }

  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== value) {
    throw new Error(`VITE_API_URL "${configured}" must be an origin only, like ${url.origin}.`);
  }
  if (!env.DEV && url.protocol !== 'https:') {
    throw new Error(`VITE_API_URL "${configured}" must use https outside development.`);
  }
  return value;
}