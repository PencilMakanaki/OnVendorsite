import { z } from 'zod';
import { emailField, nameField } from '../auth/auth.validators.js';
import { validatePassword } from '../auth/password.service.js';
import { PERMISSIONS } from '../users/permissions.js';
import { INVITABLE_ROLES } from './invitation.constants.js';

export const firstAdminSchema = z.strictObject({
  email: emailField,
  firstName: nameField('First name'),
  lastName: nameField('Last name'),
});

export const createInvitationSchema = z
  .strictObject({
    email: emailField,
    firstName: nameField('First name'),
    lastName: nameField('Last name'),
    role: z.enum(INVITABLE_ROLES, { message: 'Role must be admin, staff or agent.' }),
    permissions: z
      .array(z.enum(PERMISSIONS), {
        message: 'Permissions must be a list of known permission names.',
      })
      .max(PERMISSIONS.length, 'Too many permissions.')
      .default([]),
    code: z
      .string({ message: 'Code must be text.' })
      .trim()
      .regex(/^\d{6}$/, 'Code must be exactly 6 digits.')
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (new Set(data.permissions).size !== data.permissions.length) {
      ctx.addIssue({ code: 'custom', path: ['permissions'], message: 'Permissions must not repeat.' });
    }
    if (data.role === 'agent' && data.permissions.length > 0) {
      ctx.addIssue({ code: 'custom', path: ['permissions'], message: 'Agents cannot hold permissions.' });
    }
    if (data.role === 'admin' && !data.code) {
      ctx.addIssue({
        code: 'custom',
        path: ['code'],
        message: 'A current authenticator code is required to invite an administrator.',
      });
    }
  });

export const acceptInvitationSchema = z
  .strictObject({
    token: z
      .string({ message: 'Invitation token is required.' })
      .trim()
      .min(20, 'Invitation token is not valid.')
      .max(200, 'Invitation token is not valid.'),
    password: z
      .string({ message: 'Password is required.' })
      .superRefine((value, ctx) => {
        const check = validatePassword(value);
        if (!check.valid) ctx.addIssue({ code: 'custom', message: check.reason });
      }),
    passwordConfirmation: z.string({ message: 'Password confirmation is required.' }),
    acceptTerms: z.literal(true, { message: 'You must accept the Terms and Conditions.' }),
    acceptPrivacy: z.literal(true, { message: 'You must accept the Privacy Policy.' }),
  })
  .superRefine((data, ctx) => {
    if (data.password !== data.passwordConfirmation) {
      ctx.addIssue({
        code: 'custom',
        path: ['passwordConfirmation'],
        message: 'Passwords do not match.',
      });
    }
  });