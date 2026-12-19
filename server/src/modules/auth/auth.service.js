import { User } from '../users/user.model.js';
import { hashPassword } from './password.service.js';
import { CURRENT_POLICY_VERSION } from './auth.constants.js';
import { sendEmailVerificationCode } from './verification.service.js';
import { sendRegistrationNoticeEmail } from '../notifications/notifications.service.js';

const NOTICE_INTERVAL_MS = 60 * 60 * 1000;

// A failed email must never break registration. The person can request a new code.
async function safely(label, action) {
  try {
    await action();
  } catch (error) {
    console.error(`${label} failed:`, error.message);
  }
}

// Warn the real owner of an email that someone tried to register with it,
// at most once an hour, so this cannot be used to flood their inbox.
async function notifyExistingOwner(email) {
  const owner = await User.findOne({ email });
  if (!owner) return; // Only the phone number was a duplicate. Say nothing.

  const now = new Date();
  const cutoff = new Date(now.getTime() - NOTICE_INTERVAL_MS);
  const claimed = await User.updateOne(
    {
      _id: owner._id,
      $or: [{ lastRegistrationNoticeAt: null }, { lastRegistrationNoticeAt: { $lt: cutoff } }],
    },
    { $set: { lastRegistrationNoticeAt: now } }
  );
  if (claimed.modifiedCount !== 1) return;

  await sendRegistrationNoticeEmail({ to: owner.email, firstName: owner.firstName });
}

// Customers and vendors register the same way (decision 102). The role is fixed by the
// caller and never comes from the request.
async function registerAccount(input, role) {
  // Hash first, always, so new and duplicate registrations take similar time.
  const passwordHash = await hashPassword(input.password);
  const now = new Date();

  let user;
  try {
    user = await User.create({
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      phone: input.phone,
      passwordHash,
      role,
      status: 'pending_verification',
      passwordChangedAt: now,
      termsAcceptedAt: now,
      privacyAcceptedAt: now,
      policyVersion: CURRENT_POLICY_VERSION,
    });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    await safely('Registration notice email', () => notifyExistingOwner(input.email));
    return { created: false };
  }

  await safely('Verification email', () => sendEmailVerificationCode(user));
  return { created: true, userId: user._id };
}

export const registerCustomer = (input) => registerAccount(input, 'customer');
export const registerVendor = (input) => registerAccount(input, 'vendor');