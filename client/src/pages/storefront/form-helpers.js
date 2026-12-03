export function formatWait(seconds) {
  if (seconds < 90) return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
  return `${Math.ceil(seconds / 60)} minutes`;
}

// Splits an API error into messages for known fields and one general message.
// Keys the form has no field for, and errors with no fields at all, become the
// general message.
export function splitServerError(error, knownIds) {
  const fields = {};
  const extras = [];
  for (const [key, message] of Object.entries(error?.fields ?? {})) {
    if (knownIds.includes(key)) fields[key] = message;
    else extras.push(message);
  }

  let general = extras.join(' ');
  if (Object.keys(fields).length === 0 && !general) {
    general = error?.message ?? 'Something went wrong. Please try again.';
    if (error?.retryAfterSeconds) {
      general += ` Please try again in ${formatWait(error.retryAfterSeconds)}.`;
    }
  }
  return { fields, general };
}

// The list the error summary shows, in the order the fields appear on the page.
export function toSummary(fields, order) {
  return order.filter((id) => fields[id]).map((id) => ({ id, message: fields[id] }));
}