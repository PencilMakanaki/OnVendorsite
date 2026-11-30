import { z } from 'zod';
import { validatePassword } from './password.service.js';
import { normalisePhone } from './phone.js';

// Letters (any language), accents, spaces, apostrophes, hyphens and full stops.
const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M}' .-]*$/u;

export function nameField(label) {
  return z
    .string({ message: `${label} is required.` })
    .trim()
    .min(1, `${label} is required.`)
    .max(100, `${label} must be at most 100 characters.`)
    .regex(NAME_PATTERN, `${label} contains characters that are not allowed.`);
}

export const emailField = z
  .string({ message: 'Email is required.' })
  .trim()
  .toLowerCase()
  .max(254, 'Email address is too long.')
  .email('Email address is not valid.');

export const registerSchema = z
  .strictObject({
    firstName: nameField('First name'),
    lastName: nameField('Last name'),
    email: emailField,
    phone: z
      .string({ message: 'Phone number is required.' })
      .trim()
      .max(30, 'Phone number is too long.')
      .refine(
        (value) => normalisePhone(value) !== null,
        'Enter a Nigerian number like 08031234567, or an international number starting with +.'
      )
      .transform((value) => normalisePhone(value)),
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

export const verifyEmailSchema = z.strictObject({
  email: emailField,
  code: z
    .string({ message: 'Code is required.' })
    .trim()
    .regex(/^\d{6}$/, 'Code must be exactly 6 digits.'),
});

export const resendVerificationSchema = z.strictObject({
  email: emailField,
});