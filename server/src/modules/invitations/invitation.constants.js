export const INVITABLE_ROLES = Object.freeze(['admin', 'staff', 'agent']);

// Seconds an invitation stays valid (decision 56).
export const INVITATION_VALID_SECONDS = Object.freeze({
  admin: 48 * 60 * 60,
  staff: 7 * 24 * 60 * 60,
  agent: 7 * 24 * 60 * 60,
});

export const INVITATION_VALID_TEXT = Object.freeze({
  admin: '48 hours',
  staff: '7 days',
  agent: '7 days',
});

// The permission needed to invite each role (decision 58).
export const INVITE_PERMISSION = Object.freeze({
  admin: 'admins.invite',
  staff: 'staff.invite',
  agent: 'agents.invite',
});

export const ROLE_TEXT = Object.freeze({
  admin: 'an administrator',
  staff: 'a staff member',
  agent: 'an agent',
});