import { z } from 'zod';

const CONTROL = /[\u0000-\u001F\u007F]/;

// Invisible control characters other than a tab or a new line.
const CONTROL_IN_TEXT = /[\u0000-\u0008\u000B-\u001F\u007F]/;

// Plain text that may be empty and may have several lines. "tidy" can change it first. It is
// stored as typed and never treated as HTML.
export const plainText = (label, max, tidy = (value) => value) =>
  z
    .string({ message: `${label} must be text.` })
    .transform((value) => tidy(value.replace(/\r\n?/g, '\n')).trim())
    .refine((value) => value.length <= max, `${label} must be ${max} characters or fewer.`)
    .refine((value) => !CONTROL_IN_TEXT.test(value), `${label} has characters that cannot be used.`);

// One required line of plain text, with the spaces tidied. It is never treated as HTML.
export const plainLine = (label, max) =>
  z
    .string({ message: `${label} is required.` })
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .refine((value) => value.length > 0, `${label} is required.`)
    .refine((value) => value.length <= max, `${label} must be ${max} characters or fewer.`)
    .refine((value) => !CONTROL.test(value), `${label} has characters that cannot be used.`);
