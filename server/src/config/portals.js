export const PORTALS = Object.freeze(['storefront', 'vendor', 'admin', 'staff', 'agent', 'rider']);

// Each portal serves exactly one role (decision 26).
export const PORTAL_ROLE = Object.freeze({
  storefront: 'customer',
  vendor: 'vendor',
  admin: 'admin',
  staff: 'staff',
  agent: 'agent',
  rider: 'rider',
});

const DEVELOPMENT_ORIGIN = 'http://localhost:5173';

function parseOrigins(portal, raw, nodeEnv) {
  const settingName = `ORIGINS_${portal.toUpperCase()}`;
  const values = (raw ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  if (values.length === 0) {
    if (nodeEnv === 'production') throw new Error(`Missing required setting ${settingName}.`);
    return [DEVELOPMENT_ORIGIN];
  }

  return values.map((value) => {
    let url;
    try {
      url = new URL(value);
    } catch {
      throw new Error(`${settingName} contains "${value}", which is not a valid origin.`);
    }
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new Error(`${settingName} value "${value}" must start with http:// or https://.`);
    }
    if (url.origin !== value) {
      throw new Error(
        `${settingName} value "${value}" must be an origin only, like ${url.origin} (no path, no trailing slash).`
      );
    }
    if (nodeEnv === 'production' && url.protocol !== 'https:') {
      throw new Error(`${settingName} value "${value}" must use https in production.`);
    }
    return value;
  });
}

export function parsePortalOrigins(source, nodeEnv) {
  const result = {};
  for (const portal of PORTALS) {
    result[portal] = parseOrigins(portal, source[`ORIGINS_${portal.toUpperCase()}`], nodeEnv);
  }

  if (nodeEnv === 'production') {
    const owners = new Map();
    for (const portal of PORTALS) {
      for (const origin of result[portal]) {
        if (owners.has(origin)) {
          throw new Error(`Origin ${origin} is used by more than one portal, which is not allowed in production.`);
        }
        owners.set(origin, portal);
      }
    }
  }
  return result;
}

// The origin decides the portal. If one origin serves several portals
// (development only), the X-Portal header must name one of them.
export function resolvePortal(portalOrigins, origin, requestedPortal) {
  if (!origin) return { error: 'ORIGIN_REQUIRED' };

  const candidates = PORTALS.filter((portal) => portalOrigins[portal].includes(origin));
  if (candidates.length === 0) return { error: 'ORIGIN_NOT_ALLOWED' };
  if (candidates.length === 1) return { portal: candidates[0] };

  if (typeof requestedPortal === 'string' && candidates.includes(requestedPortal)) {
    return { portal: requestedPortal };
  }
  return { error: 'PORTAL_REQUIRED' };
}