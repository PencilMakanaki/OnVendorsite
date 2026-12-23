export const RECOMMENDATIONS = Object.freeze(['approve', 'request_changes', 'reject']);

export const CHECKLIST_ITEMS = Object.freeze([
  'guarantorsContacted',
  'documentsReviewed',
  'businessVisited',
  'productsInspected',
]);

export const MAX_NOTES_LENGTH = 2000;

// An agent sees a case only while it is assigned to them and in one of these states (decision 129).
export const AGENT_VISIBLE_STATUSES = Object.freeze(['assigned', 'report_received']);