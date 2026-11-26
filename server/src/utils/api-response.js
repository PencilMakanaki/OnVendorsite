// The one shape every error response uses.
export function failure(code, message, fields) {
  return {
    success: false,
    error: { code, message, ...(fields ? { fields } : {}) },
  };
}

// Turns Zod's list of problems into { fieldName: "message" }.
// Only the first problem for each field is kept.
export function fieldErrorsFromIssues(issues) {
  const fields = {};

  for (const issue of issues) {
    let key;
    let message;

    if (issue.code === 'unrecognized_keys') {
      key = '_request';
      message = 'Request contains unexpected fields.';
    } else if (issue.path.length === 0) {
      key = '_request';
      message = 'Request body must be a JSON object.';
    } else {
      key = issue.path.join('.');
      message = issue.message;
    }

    if (!fields[key]) fields[key] = message;
  }

  return fields;
}