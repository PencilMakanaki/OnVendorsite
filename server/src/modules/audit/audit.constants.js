// The actions the system can record. Adding one is a deliberate change, so a typo cannot
// quietly create a record nobody searches for.
export const AUDIT_ACTIONS = Object.freeze([
  'application.created',
  'application.submitted',
  'application.withdrawn',
  'application.assigned',
  'application.report_submitted',
  'application.approved',
  'application.changes_requested',
  'application.rejected',
  'document.uploaded',
  'document.viewed',
  'document.deleted',
  'sensitive.revealed',
  'store.created',
  'store.profile_updated',
  'branch.added',
  'branch.updated',
  'branch.closed',
  'branch.reopened',
  'branch.made_main',
]);

export const AUDIT_TARGET_TYPES = Object.freeze(['application', 'document', 'store', 'branch', 'user', 'system']);