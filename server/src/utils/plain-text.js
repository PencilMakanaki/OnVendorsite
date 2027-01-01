import { z } from 'zod';

const CONTROL = /[\u0000-\u001F\u007F]/;

// One required line of plain text, with the spaces tidied. It is never treated as HTML.
export const plainLine = (label, max) =>
  z
    .string({ message: `${label} is required.` })
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .refine((value) => value.length > 0, `${label} is required.`)
    .refine((value) => value.length <= max, `${label} must be ${max} characters or fewer.`)
    .refine((value) => !CONTROL.test(value), `${label} has characters that cannot be used.`);
