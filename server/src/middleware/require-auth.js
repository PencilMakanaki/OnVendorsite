import { authenticateAccess } from '../modules/auth/session.service.js';
import { readTokens } from '../modules/auth/cookies.js';
import { csrfMatches } from '../modules/auth/tokens.js';
import { failure } from '../utils/api-response.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Run requirePortal first. On success, req.auth is { user, session }.
export async function requireAuth(req, res, next) {
  const { accessToken } = readTokens(req);
  const auth = await authenticateAccess(accessToken, req.portal);
  if (!auth) return res.status(401).json(failure('UNAUTHENTICATED', 'Please log in.'));

  if (!SAFE_METHODS.has(req.method) && !csrfMatches(String(auth.session._id), req.get('x-csrf-token'))) {
    return res.status(403).json(failure('CSRF_TOKEN_INVALID', 'Security token missing or invalid.'));
  }

  req.auth = auth;
  next();
}