import { env } from '../config/env.js';
import { resolvePortal } from '../config/portals.js';
import { failure } from '../utils/api-response.js';

const MESSAGES = {
  ORIGIN_REQUIRED: 'Request origin is required.',
  ORIGIN_NOT_ALLOWED: 'Request origin is not allowed.',
  PORTAL_REQUIRED: 'The portal could not be determined.',
};

export function requirePortal(req, res, next) {
  const result = resolvePortal(env.portalOrigins, req.get('origin'), req.get('x-portal'));
  if (result.error) {
    return res.status(403).json(failure(result.error, MESSAGES[result.error]));
  }
  req.portal = result.portal;
  next();
}