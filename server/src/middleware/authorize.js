import { failure } from '../utils/api-response.js';
import { PERMISSIONS } from '../modules/users/permissions.js';
import { ROLES, ROLES_WITH_PERMISSIONS } from '../modules/users/user.constants.js';

// Run these after requireAuth, which sets req.auth. They never say which role
// or permission was missing.
function forbid(res) {
  return res.status(403).json(failure('FORBIDDEN', 'You do not have permission to do this.'));
}

function currentUser(req, res) {
  const user = req.auth?.user;
  if (!user) {
    res.status(401).json(failure('UNAUTHENTICATED', 'Please log in.'));
    return null;
  }
  return user;
}

// A typo in a role or permission name is a coding mistake, so it fails loudly
// when the route is set up, not quietly when a user arrives.
function requireKnown(kind, values, known) {
  if (values.length === 0) throw new Error(`${kind} check needs at least one value.`);
  for (const value of values) {
    if (!known.includes(value)) throw new Error(`Unknown ${kind} "${value}".`);
  }
}

export function requireRole(...roles) {
  requireKnown('role', roles, ROLES);

  return function requireRoleMiddleware(req, res, next) {
    const user = currentUser(req, res);
    if (!user) return undefined;
    if (!roles.includes(user.role)) return forbid(res);
    return next();
  };
}

// The user must hold EVERY listed permission. Admins get no automatic bypass.
export function requirePermission(...permissions) {
  requireKnown('permission', permissions, PERMISSIONS);

  return function requirePermissionMiddleware(req, res, next) {
    const user = currentUser(req, res);
    if (!user) return undefined;

    // Only staff and admin accounts can hold permissions at all.
    if (!ROLES_WITH_PERMISSIONS.includes(user.role)) return forbid(res);

    const held = new Set(user.permissions ?? []);
    if (!permissions.every((permission) => held.has(permission))) return forbid(res);
    return next();
  };
}