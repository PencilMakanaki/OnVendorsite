import { describe, it, expect } from 'vitest';
import { PORTALS, PORTAL_ROLE, parsePortalOrigins, resolvePortal } from './portals.js';

const productionSource = {
  ORIGINS_STOREFRONT: 'https://www.onvendorsite.com',
  ORIGINS_VENDOR: 'https://vendor.onvendorsite.com',
  ORIGINS_ADMIN: 'https://admin.onvendorsite.com',
  ORIGINS_STAFF: 'https://staff.onvendorsite.com',
  ORIGINS_AGENT: 'https://agents.onvendorsite.com',
  ORIGINS_RIDER: 'https://rider.onvendorsite.com',
};

describe('portal settings', () => {
  it('maps the six portals to six different roles', () => {
    expect(PORTALS).toHaveLength(6);
    expect(new Set(Object.values(PORTAL_ROLE)).size).toBe(6);
  });

  it('uses the local default for every portal outside production', () => {
    const origins = parsePortalOrigins({}, 'development');
    for (const portal of PORTALS) expect(origins[portal]).toEqual(['http://localhost:5173']);
  });

  it('accepts six separate https origins in production', () => {
    const origins = parsePortalOrigins(productionSource, 'production');
    expect(origins.agent).toEqual(['https://agents.onvendorsite.com']);
  });

  it('requires every origin in production', () => {
    const { ORIGINS_VENDOR, ...missingOne } = productionSource;
    expect(() => parsePortalOrigins(missingOne, 'production')).toThrow(/ORIGINS_VENDOR/);
  });

  it('rejects http in production and malformed origins anywhere', () => {
    expect(() =>
      parsePortalOrigins({ ...productionSource, ORIGINS_ADMIN: 'http://admin.onvendorsite.com' }, 'production')
    ).toThrow(/https/);
    expect(() => parsePortalOrigins({ ORIGINS_ADMIN: 'not a url' }, 'development')).toThrow();
    expect(() =>
      parsePortalOrigins({ ORIGINS_ADMIN: 'https://admin.example.com/path' }, 'development')
    ).toThrow();
  });

  it('rejects one origin shared by two portals in production', () => {
    expect(() =>
      parsePortalOrigins({ ...productionSource, ORIGINS_STAFF: productionSource.ORIGINS_ADMIN }, 'production')
    ).toThrow(/more than one portal/);
  });
});

describe('resolvePortal', () => {
  const production = parsePortalOrigins(productionSource, 'production');
  const development = parsePortalOrigins({}, 'development');

  it('lets the origin decide, ignoring a header that names another portal', () => {
    expect(resolvePortal(production, 'https://agents.onvendorsite.com', 'admin')).toEqual({
      portal: 'agent',
    });
  });

  it('needs a valid X-Portal header when an origin is shared in development', () => {
    const origin = 'http://localhost:5173';
    expect(resolvePortal(development, origin, undefined)).toEqual({ error: 'PORTAL_REQUIRED' });
    expect(resolvePortal(development, origin, 'nonsense')).toEqual({ error: 'PORTAL_REQUIRED' });
    expect(resolvePortal(development, origin, 'vendor')).toEqual({ portal: 'vendor' });
  });

  it('rejects a missing or unknown origin', () => {
    expect(resolvePortal(development, undefined, 'vendor')).toEqual({ error: 'ORIGIN_REQUIRED' });
    expect(resolvePortal(development, 'https://evil.example.com', 'vendor')).toEqual({
      error: 'ORIGIN_NOT_ALLOWED',
    });
  });
});