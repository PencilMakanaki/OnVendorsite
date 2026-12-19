export const ROLES = Object.freeze([
  'customer',
  'vendor',
  'rider',
  'agent',
  'staff',
  'admin',
]);

export const USER_STATUSES = Object.freeze([
  'pending_verification',
  'active',
  'suspended',
  'deactivated',
]);

// Only these roles may hold a permissions list.
export const ROLES_WITH_PERMISSIONS = Object.freeze(['staff', 'admin']);

// These roles cannot use the system without MFA (decision 45).
export const ROLES_REQUIRING_MFA = Object.freeze(['admin', 'staff']);

// Roles that create their own account and verify their email (decision 102). Admin, staff
// and agent accounts arrive only by invitation, so email verification must never activate
// them. Riders join this list in Phase 12.
export const SELF_REGISTERED_ROLES = Object.freeze(['customer', 'vendor']);
