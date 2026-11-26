import { User } from '../users/user.model.js';
import { hashPassword } from './password.service.js';
import { CURRENT_POLICY_VERSION } from './auth.constants.js';

export async function registerCustomer(input) {
  // Hash first, always. A duplicate registration then takes about as long as a
  // new one, so response time does not reveal which emails exist.
  const passwordHash = await hashPassword(input.password);
  const now = new Date();

  try {
    const user = await User.create({
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      phone: input.phone,
      passwordHash,
      role: 'customer',
      status: 'pending_verification',
      passwordChangedAt: now,
      termsAcceptedAt: now,
      privacyAcceptedAt: now,
      policyVersion: CURRENT_POLICY_VERSION,
    });
    return { created: true, userId: user._id };
  } catch (error) {
    // 11000 means the database refused a duplicate email or phone number.
    if (error?.code === 11000) return { created: false };
    throw error;
  }
}