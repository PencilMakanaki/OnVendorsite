import helmet from 'helmet';

// Headers for a JSON-only API (decision 42). HSTS is production only, because
// in development it would make the browser insist on HTTPS for localhost.
export function securityHeaders(nodeEnv) {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
    strictTransportSecurity:
      nodeEnv === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
  });
}
