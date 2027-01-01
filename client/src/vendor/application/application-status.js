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

// A new application can start when there is none, or the last one is over (decision 103).
export function canStart(application) {
  return !application || ['rejected', 'withdrawn'].includes(application.status);
}
