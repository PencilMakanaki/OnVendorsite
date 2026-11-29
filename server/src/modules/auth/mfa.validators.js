import { z } from 'zod';

const codeField = z
  .string({ message: 'Code is required.' })
  .trim()
  .regex(/^\d{6}$/, 'Code must be exactly 6 digits.');

export const mfaCodeSchema = z.strictObject({ code: codeField });

// A recovery code is shape-checked inside the service, so a malformed one is
// counted like any other wrong guess.
export const mfaRecoverySchema = z.strictObject({
  code: z
    .string({ message: 'Recovery code is required.' })
    .trim()
    .min(1, 'Recovery code is required.')
    .max(40, 'Recovery code is too long.'),
});

export const mfaPasswordCodeSchema = z.strictObject({
  password: z
    .string({ message: 'Password is required.' })
    .min(1, 'Password is required.')
    .max(1024, 'Password is too long.'),
  code: codeField,
});