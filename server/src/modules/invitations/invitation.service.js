import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import { User } from '../users/user.model.js';
import { DEFAULT_PERMISSIONS_BY_ROLE } from '../users/permissions.js';
import { generateToken, hashToken } from '../auth/tokens.js';
import { hashPassword } from '../auth/password.service.js';
import { CURRENT_POLICY_VERSION } from '../auth/auth.constants.js';
import { Invitation } from './invitation.model.js';
import { INVITATION_VALID_SECONDS } from './invitation.constants.js';
import { firstAdminSchema } from './invitation.validators.js';

class NotAccepted extends Error {}

// The token sits after the # so it never reaches server logs or referrer headers.
// The page at /accept-invitation belongs to the React portals, built later.
export function buildInvitationLink(role, token) {
  return `${env.portalOrigins[role][0]}/accept-invitation#token=${token}`;
}

function statusOf(doc, now) {
  if (doc.usedAt) return 'used';
  if (doc.revokedAt) return 'revoked';
  if (doc.expiresAt <= now) return 'expired';
  return 'live';
}

// The only invitation fields that are ever sent to a browser. Never the token.
export function toPublicInvitation(doc, now = new Date()) {
  return {
    id: String(doc._id),
    email: doc.email,
    firstName: doc.firstName,
    lastName: doc.lastName,
    role: doc.role,
    permissions: [...doc.permissions],
    status: statusOf(doc, now),
    expiresAt: doc.expiresAt,
    createdAt: doc.createdAt,
    usedAt: doc.usedAt,
    revokedAt: doc.revokedAt,
  };
}

// Creates an invitation and revokes any earlier live one for the same email.
// It does not send email. Returns { status: 'ok', invitation, token } or a failure status.
export async function createInvitation({ email, firstName, lastName, role, permissions = [], inviter = null }) {
  if (await User.exists({ email })) return { status: 'email_in_use' };

  const now = new Date();
  await Invitation.updateMany({ email, live: true }, { $set: { live: false, revokedAt: now } });

  const token = generateToken();
  try {
    const invitation = await Invitation.create({
      email,
      firstName,
      lastName,
      role,
      permissions,
      tokenHash: hashToken(token),
      invitedBy: inviter?._id,
      source: inviter ? 'user' : 'server_command',
      expiresAt: new Date(now.getTime() + INVITATION_VALID_SECONDS[role] * 1000),
    });
    return { status: 'ok', invitation, token };
  } catch (error) {
    // Another invitation for the same email was created at the same moment.
    if (error?.code === 11000) return { status: 'conflict' };
    throw error;
  }
}

// The server command for the very first administrator (decision 55).
export async function createFirstAdminInvitation(input) {
  const parsed = firstAdminSchema.safeParse(input);
  if (!parsed.success) {
    return { status: 'invalid', message: parsed.error.issues[0]?.message ?? 'Invalid input.' };
  }

  if (await User.exists({ role: 'admin', status: 'active' })) return { status: 'admin_exists' };

  const result = await createInvitation({
    ...parsed.data,
    role: 'admin',
    permissions: [...DEFAULT_PERMISSIONS_BY_ROLE.admin],
    inviter: null,
  });
  if (result.status !== 'ok') return result;

  return { ...result, link: buildInvitationLink('admin', result.token) };
}

export async function listInvitations() {
  const now = new Date();
  const docs = await Invitation.find().sort({ createdAt: -1 }).limit(100).lean();
  return docs.map((doc) => toPublicInvitation(doc, now));
}

export async function revokeInvitation(id) {
  if (!mongoose.isValidObjectId(id)) return { status: 'not_found' };

  const revoked = await Invitation.updateOne(
    { _id: id, live: true },
    { $set: { live: false, revokedAt: new Date() } }
  );
  return revoked.modifiedCount === 1 ? { status: 'ok' } : { status: 'not_found' };
}

// Every failure looks the same to the caller: { accepted: false }.
export async function acceptInvitation({ token, password }) {
  const now = new Date();
  const invitation = await Invitation.findOne({
    tokenHash: hashToken(token),
    live: true,
    expiresAt: { $gt: now },
  });
  if (!invitation) return { accepted: false };

  const passwordHash = await hashPassword(password);

  const session = await mongoose.startSession();
  let user;
  try {
    await session.withTransaction(async () => {
      // Marking the invitation used is the check: only one request can ever do it.
      const used = await Invitation.updateOne(
        { _id: invitation._id, live: true, expiresAt: { $gt: now } },
        { $set: { live: false, usedAt: now } },
        { session }
      );
      if (used.modifiedCount !== 1) throw new NotAccepted();

      // A first-admin invitation (from the server command) can only ever create the
      // very first administrator. It is refused if an active admin exists, and
      // accepting one retires every other first-admin invitation. Revoking the
      // others also makes two simultaneous accepts collide, so only one wins.
      if (invitation.role === 'admin' && invitation.source === 'server_command') {
        if (await User.exists({ role: 'admin', status: 'active' }).session(session)) {
          throw new NotAccepted();
        }
        await Invitation.updateMany(
          { _id: { $ne: invitation._id }, live: true, role: 'admin', source: 'server_command' },
          { $set: { live: false, revokedAt: now } },
          { session }
        );
      }

      const [created] = await User.create(
        [
          {
            email: invitation.email,
            firstName: invitation.firstName,
            lastName: invitation.lastName,
            passwordHash,
            role: invitation.role,
            permissions: [...invitation.permissions],
            status: 'active',
            emailVerifiedAt: now,
            passwordChangedAt: now,
            termsAcceptedAt: now,
            privacyAcceptedAt: now,
            policyVersion: CURRENT_POLICY_VERSION,
          },
        ],
        { session }
      );
      user = created;
    });
  } catch (error) {
    // 11000: an account with this email appeared after the invitation was sent.
    if (error instanceof NotAccepted || error?.code === 11000) return { accepted: false };
    throw error;
  } finally {
    await session.endSession();
  }

  return { accepted: true, user };
}