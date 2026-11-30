import { createInvitationSchema, acceptInvitationSchema } from './invitation.validators.js';
import {
  createInvitation,
  listInvitations,
  revokeInvitation,
  acceptInvitation,
  buildInvitationLink,
  toPublicInvitation,
} from './invitation.service.js';
import { INVITE_PERMISSION, INVITATION_VALID_TEXT, ROLE_TEXT } from './invitation.constants.js';
import { hasPermission, forbid } from '../../middleware/authorize.js';
import { confirmMfaCode } from '../auth/mfa.service.js';
import { respondWithFailure, CODE_FAILURE } from '../auth/mfa.controller.js';
import { sendInvitationEmail } from '../notifications/notifications.service.js';
import { validateBody } from '../../utils/validate.js';
import { failure } from '../../utils/api-response.js';

export async function create(req, res) {
  const data = validateBody(createInvitationSchema, req.body, res);
  if (!data) return;
  const inviter = req.auth.user;

  // Cheap checks first, so a refused request never uses up an authenticator code.
  if (!hasPermission(inviter, INVITE_PERMISSION[data.role])) return forbid(res);
  if (data.role === 'admin' && inviter.role !== 'admin') return forbid(res);
  if (!data.permissions.every((permission) => hasPermission(inviter, permission))) return forbid(res);

  if (data.role === 'admin') {
    const confirmed = await confirmMfaCode(req.auth, data.code);
    if (confirmed.status !== 'ok') return respondWithFailure(req, res, confirmed, CODE_FAILURE);
  }

  const result = await createInvitation({
    email: data.email,
    firstName: data.firstName,
    lastName: data.lastName,
    role: data.role,
    permissions: data.permissions,
    inviter,
  });

  if (result.status === 'email_in_use') {
    return res
      .status(409)
      .json(failure('EMAIL_IN_USE', 'This email address already has an account.'));
  }
  if (result.status !== 'ok') {
    return res
      .status(409)
      .json(failure('INVITATION_CONFLICT', 'Another invitation for this email was just created. Please try again.'));
  }

  // A failed email must never lose the invitation. The inviter can revoke and resend.
  let emailSent = true;
  try {
    await sendInvitationEmail({
      to: data.email,
      firstName: data.firstName,
      roleText: ROLE_TEXT[data.role],
      link: buildInvitationLink(data.role, result.token),
      validFor: INVITATION_VALID_TEXT[data.role],
    });
  } catch (error) {
    emailSent = false;
    console.error('Invitation email failed:', error.message);
  }

  res.status(201).json({
    success: true,
    data: { invitation: toPublicInvitation(result.invitation), emailSent },
  });
}

export async function list(req, res) {
  const invitations = await listInvitations();
  res.status(200).json({ success: true, data: { invitations } });
}

export async function revoke(req, res) {
  const result = await revokeInvitation(req.params.id);
  if (result.status !== 'ok') {
    return res.status(404).json(failure('NOT_FOUND', 'Invitation not found.'));
  }
  res.status(200).json({ success: true, data: { message: 'Invitation revoked.' } });
}

export async function accept(req, res) {
  const data = validateBody(acceptInvitationSchema, req.body, res);
  if (!data) return;

  const result = await acceptInvitation(data);
  if (!result.accepted) {
    return res
      .status(400)
      .json(failure('INVALID_INVITATION', 'This invitation is invalid or has expired.'));
  }

  res.status(201).json({
    success: true,
    data: { message: 'Your account has been created. Please log in to finish setting up.' },
  });
}