const NO_APPLICATION = 'You have not started an application.';
const UNKNOWN_STATUS = 'We cannot show your status right now.';

// Approval is described honestly: stores come in Phase 7 (decision 146).
const STATUS_TEXT = new Map([
  ['draft', 'Your application is started but not sent.'],
  [
    'awaiting_assignment',
    'We have received your application. It is waiting to be given to an agent.',
  ],
  ['assigned', 'An agent is checking your details.'],
  ['report_received', 'The agent has sent a report. We are reviewing it.'],
  ['changes_requested', 'We need some changes before we can decide.'],
  ['approved', 'Your application is approved. Setting up a store is not available yet.'],
  ['rejected', 'Your application was not approved.'],
  ['withdrawn', 'You withdrew this application.'],
]);
const STATUSES_WITH_MESSAGE = ['changes_requested', 'rejected'];

export function describeStatus(application) {
  if (!application) return NO_APPLICATION;
  return STATUS_TEXT.get(application.status) ?? UNKNOWN_STATUS;
}

export function messageFor(application) {
  return STATUSES_WITH_MESSAGE.includes(application?.status)
    ? (application.decision?.message ?? null)
    : null;
}

// Until an agent is assigned (decision 120). The server checks again.
export function canWithdraw(application) {
  return ['draft', 'changes_requested', 'awaiting_assignment'].includes(application?.status);
}

const HISTORY_TEXT = new Map([
  ['awaiting_assignment', 'Sent'],
  ['assigned', 'Given to an agent'],
  ['report_received', 'Report received from the agent'],
  ['changes_requested', 'Changes requested'],
  ['approved', 'Approved'],
  ['rejected', 'Not approved'],
  ['withdrawn', 'Withdrawn'],
]);

export function describeChange({ from, to }) {
  if (from === 'changes_requested' && to === 'awaiting_assignment') return 'Sent again';
  return HISTORY_TEXT.get(to) ?? 'Status changed';
}

// A new application can start when there is none, or the last one is over (decision 103).
export function canStart(application) {
  return !application || ['rejected', 'withdrawn'].includes(application.status);
}
