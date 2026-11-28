import cors from 'cors';

// An explicit allowlist built from the six portal origins (decision 43).
// A disallowed origin, or a request with no Origin, gets no CORS headers.
export function createCors(portalOrigins) {
  const allowed = new Set(Object.values(portalOrigins).flat());

  return cors({
    origin(origin, callback) {
      callback(null, Boolean(origin) && allowed.has(origin));
    },
    credentials: true,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Portal'],
    exposedHeaders: ['Retry-After'],
    maxAge: 600,
    optionsSuccessStatus: 204,
  });
}