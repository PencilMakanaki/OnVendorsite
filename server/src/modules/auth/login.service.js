import { User } from '../users/user.model.js';
import { ROLES_REQUIRING_MFA, SELF_REGISTERED_ROLES } from '../users/user.constants.js';
import { hashPassword, verifyPassword, needsRehash } from './password.service.js';
import { createSession } from './session.service.js';
import { PORTAL_ROLE } from '../../config/portals.js';

let dummyHash;

// A real hash to check against when the email is unknown, so an unknown email
// costs the same time as a wrong password.
function getDummyHash() {
  dummyHash ??= hashPassword('dummy-password-for-timing-only');
  return dummyHash;
}

export async function loginUser({ email, password, portal, userAgent, ip }) {
  const user = await User.findOne({ email }).select('+passwordHash');

  const passwordOk = await verifyPassword(password, user ? user.passwordHash : await getDummyHash());
  if (!user || !passwordOk) return { ok: false, reason: 'invalid_credentials' };

  if (user.role !== PORTAL_ROLE[portal]) return { ok: false, reason: 'invalid_credentials' };

  // Only said after the password has been proven correct.
  if (SELF_REGISTERED_ROLES.includes(user.role) && user.status === 'pending_verification') {
    return { ok: false, reason: 'email_not_verified' };
  }
  if (user.status !== 'active') return { ok: false, reason: 'invalid_credentials' };

  if (needsRehash(user.passwordHash)) {
    try {
      const upgraded = await hashPassword(password);
      await User.updateOne({ _id: user._id }, { $set: { passwordHash: upgraded } });
    } catch {
      // An old password that breaks today's rules keeps its old hash. Login still works.
    }
  }

  // Accounts that use or require MFA get a half-open session. The last-login time
  // is recorded only once MFA is complete.
  const needsMfa = Boolean(user.mfaEnabled) || ROLES_REQUIRING_MFA.includes(user.role);
  if (!needsMfa) {
    await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
  }

  const created = await createSession({
    user,
    portal,
    userAgent,
    ip,
    mfaStage: needsMfa ? 'pending' : 'complete',
  });
  return { ok: true, user, ...created };
}