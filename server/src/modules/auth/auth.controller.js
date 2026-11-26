import { registerSchema } from './auth.validators.js';
import { registerCustomer } from './auth.service.js';
import { REGISTRATION_MESSAGE } from './auth.constants.js';
import { failure, fieldErrorsFromIssues } from '../../utils/api-response.js';

export async function register(req, res) {
  const parsed = registerSchema.safeParse(req.body);

  if (!parsed.success) {
    return res
      .status(400)
      .json(
        failure(
          'VALIDATION_FAILED',
          'Some fields need attention.',
          fieldErrorsFromIssues(parsed.error.issues)
        )
      );
  }

  await registerCustomer(parsed.data);

  // Same status and body whether the account was created or already existed.
  return res.status(202).json({ success: true, data: { message: REGISTRATION_MESSAGE } });
}