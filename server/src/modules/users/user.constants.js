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
