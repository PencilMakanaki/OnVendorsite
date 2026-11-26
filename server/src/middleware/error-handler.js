import { failure } from '../utils/api-response.js';

export function notFoundHandler(req, res) {
  res.status(404).json(failure('NOT_FOUND', 'Route not found.'));
}

// Express recognises an error handler by its four parameters, so keep "next".
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json(failure('INVALID_JSON', 'Request body is not valid JSON.'));
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json(failure('PAYLOAD_TOO_LARGE', 'Request body is too large.'));
  }

  // Log the error but never the request body, which may contain passwords.
  console.error('Unexpected error:', err.stack || err.message);
  return res.status(500).json(failure('INTERNAL_ERROR', 'Something went wrong.'));
}