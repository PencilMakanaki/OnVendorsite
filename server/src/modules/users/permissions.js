// The single list of valid permission names.
// We add more only when a module that needs them is built.
export const PERMISSIONS = Object.freeze([
  'vendors.view',
  'vendors.approve',
  'applications.view',
  'applications.assign',
  'applications.reveal',
  'products.manage',
  'orders.view',
  'payroll.view',
  'payroll.run',
  'commission.edit',
  'payouts.approve',
  'audit.view',
  'staff.invite',
  'agents.invite',
  'admins.invite',
  'invitations.view',
  'invitations.revoke',
]);

// Permissions a new account of each role starts with.
// Customers, vendors, riders and agents are limited by their role and by
// ownership of their own records, not by this list. Staff start with none and
// are given permissions person by person. Admins start with all of them.
export const DEFAULT_PERMISSIONS_BY_ROLE = Object.freeze({
  customer: [],
  vendor: [],
  rider: [],
  agent: [],
  staff: [],
  admin: [...PERMISSIONS],
});