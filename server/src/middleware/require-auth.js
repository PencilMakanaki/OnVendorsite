import { authenticateAccess } from '../modules/auth/session.service.js';
import { readTokens } from '../modules/auth/cookies.js';
import { csrfMatches } from '../modules/auth/tokens.js';
import { failure } from '../utils/api-response.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function buildRequireAuth({ allowPending }) {
  return async function requireAuthMiddleware(req, res, next) {
    const { accessToken } = readTokens(req);
    const auth = await authenticateAccess(accessToken, req.portal, { allowPending });
    if (!auth) return res.status(401).json(failure('UNAUTHENTICATED', 'Please log in.'));

    if (!SAFE_METHODS.has(req.method) && !csrfMatches(String(auth.session._id), req.get('x-csrf-token'))) {
      return res.status(403).json(failure('CSRF_TOKEN_INVALID', 'Security token missing or invalid.'));
    }

    req.auth = auth;
    next();
  };
}

// Run requirePortal first. On success, req.auth is { user, session }.
// requireAuth refuses half-open (pending MFA) sessions. Only the session lookup
// and the MFA routes use requireAuthOrPending.
export const requireAuth = buildRequireAuth({ allowPending: false });
export const requireAuthOrPending = buildRequireAuth({ allowPending: true });