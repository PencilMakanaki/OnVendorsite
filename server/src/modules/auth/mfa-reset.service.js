import { User } from '../users/user.model.js';
import { revokeAllForUser } from './session.service.js';
import { clearMfaThrottle } from './login-throttle.service.js';
import { sendMfaResetEmail } from '../notifications/notifications.service.js';

// The server-side way back in when a device and its recovery codes are lost
// (decision 60). It never touches the password.
export async function resetMfaForUser(email) {
  const user = await User.findOne({ email });
  if (!user) return { status: 'not_found' };

  await User.updateOne(
    { _id: user._id },
    {
      $set: { mfaEnabled: false },
      $unset: {
        mfaEnabledAt: '',
        mfaSecretEnc: '',
        mfaPendingSecretEnc: '',
        mfaLastTimeStep: '',
        mfaRecoveryCodeHashes: '',
      },
    }
  );

  const sessionsRevoked = await revokeAllForUser(user._id, 'mfa_reset');
  await clearMfaThrottle(user._id);

  // A failed notice must never undo the reset.
  try {
    await sendMfaResetEmail({ to: user.email, firstName: user.firstName });
  } catch (error) {
    console.error('MFA reset notice failed:', error.message);
  }

  return { status: 'ok', role: user.role, sessionsRevoked };
}