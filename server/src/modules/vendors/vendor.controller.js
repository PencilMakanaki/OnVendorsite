import { registerSchema } from '../auth/auth.validators.js';
import { registerVendor } from '../auth/auth.service.js';
import { REGISTRATION_MESSAGE } from '../auth/auth.constants.js';
import { validateBody } from '../../utils/validate.js';

export async function register(req, res) {
  const data = validateBody(registerSchema, req.body, res);
  if (!data) return;

  await registerVendor(data);

  // Same status and body whether the account was created or already existed (decision 16).
  res.status(202).json({ success: true, data: { message: REGISTRATION_MESSAGE } });
}