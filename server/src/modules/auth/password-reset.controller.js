import { forgotPasswordSchema, resetPasswordSchema } from './password-reset.validators.js';
import { requestPasswordReset, resetPassword } from './password-reset.service.js';
import {
  FORGOT_PASSWORD_MESSAGE,
  PASSWORD_RESET_DONE_MESSAGE,
  INVALID_RESET_CODE_MESSAGE,
} from './auth.constants.js';
import { validateBody } from '../../utils/validate.js';
import { failure } from '../../utils/api-response.js';

export async function forgotPassword(req, res) {
  const data = validateBody(forgotPasswordSchema, req.body, res);
  if (!data) return;

  // A problem sending the email must not reveal anything to the caller.
  try {
    await requestPasswordReset(data);
  } catch (error) {
    console.error('Password reset request failed:', error.message);
  }

  // Same status and body whether or not an email was sent.
  res.status(202).json({ success: true, data: { message: FORGOT_PASSWORD_MESSAGE } });
}

export async function resetPasswordHandler(req, res) {
  const data = validateBody(resetPasswordSchema, req.body, res);
  if (!data) return;

  const result = await resetPassword(data);
  if (!result.reset) {
    return res.status(400).json(failure('INVALID_OR_EXPIRED_CODE', INVALID_RESET_CODE_MESSAGE));
  }
  res.status(200).json({ success: true, data: { message: PASSWORD_RESET_DONE_MESSAGE } });
}