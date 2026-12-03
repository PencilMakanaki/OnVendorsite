const FALLBACK = '/account';

// Only paths inside this site are allowed (decision 77).
export function safeReturnPath(candidate, fallback = FALLBACK) {
  if (typeof candidate !== 'string') return fallback;
  if (candidate.length === 0 || candidate.length > 300) return fallback;
  if (!candidate.startsWith('/') || candidate.startsWith('//')) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(candidate)) return fallback;
  if (/^\/(login|register|verify-email)(\/|\?|#|$)/.test(candidate)) return fallback;
  return candidate;
}