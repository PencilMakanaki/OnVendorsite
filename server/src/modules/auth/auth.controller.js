import { registerSchema, verifyEmailSchema, resendVerificationSchema } from './auth.validators.js';
import { registerCustomer } from './auth.service.js';
import { verifyEmailCode, resendEmailVerification } from './verification.service.js';
import {
  REGISTRATION_MESSAGE,
  RESEND_MESSAGE,
  VERIFIED_MESSAGE,
  INVALID_CODE_MESSAGE,
} from './auth.constants.js';
import { failure, fieldErrorsFromIssues } from '../../utils/api-response.js';

// Returns the cleaned data, or sends a 400 and returns null.
function validate(schema, body, res) {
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

export async function register(req, res) {
  const data = validate(registerSchema, req.body, res);
  if (!data) return;

  await registerCustomer(data);

  // Same status and body whether the account was created or already existed.
  res.status(202).json({ success: true, data: { message: REGISTRATION_MESSAGE } });
}

export async function verifyEmail(req, res) {
  const data = validate(verifyEmailSchema, req.body, res);
  if (!data) return;

  const result = await verifyEmailCode(data);
  if (!result.verified) {
    return res.status(400).json(failure('INVALID_OR_EXPIRED_CODE', INVALID_CODE_MESSAGE));
  }
  res.status(200).json({ success: true, data: { message: VERIFIED_MESSAGE } });
}

export async function resendVerification(req, res) {
  const data = validate(resendVerificationSchema, req.body, res);
  if (!data) return;

  await resendEmailVerification(data);

  // Same response whether or not an email was sent.
  res.status(202).json({ success: true, data: { message: RESEND_MESSAGE } });
}