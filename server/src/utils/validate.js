import { failure, fieldErrorsFromIssues } from './api-response.js';

// Returns the cleaned data, or sends a 400 and returns null.
export function validateBody(schema, body, res) {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;

  res
    .status(400)
    .json(
      failure(
        'VALIDATION_FAILED',
        'Some fields need attention.',
        fieldErrorsFromIssues(parsed.error.issues)
      )
    );
  return null;
}