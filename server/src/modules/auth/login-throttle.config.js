// Failures 1 and 2 have no wait. Failure 3 waits one step, and so on (decision 29).
export const FREE_FAILURES = 2;
export const STEP_SECONDS = 15;
export const FAILURE_MEMORY_MS = 24 * 60 * 60 * 1000;
export const ALERT_AFTER_FAILURES = 5;
export const ALERT_INTERVAL_MS = 60 * 60 * 1000;
