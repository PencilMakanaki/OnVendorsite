import { z } from 'zod';
import { emailField } from './auth.validators.js';
import { validatePassword } from './password.service.js';

export const forgotPasswordSchema = z.strictObject({
  email: emailField,
});

export const resetPasswordSchema = z
  .strictObject({
    email: emailField,
    code: z
      .string({ message: 'Code is required.' })
      .trim()
      .regex(/^\d{8}$/, 'Code must be exactly 8 digits.'),
    password: z
      .string({ message: 'Password is required.' })
      .superRefine((value, ctx) => {
        const check = validatePassword(value);
        if (!check.valid) ctx.addIssue({ code: 'custom', message: check.reason });
      }),
    passwordConfirmation: z.string({ message: 'Password confirmation is required.' }),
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