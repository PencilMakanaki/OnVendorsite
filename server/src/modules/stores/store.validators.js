import { z } from 'zod';
import { MAX_ABOUT_LENGTH, MAX_SHORT_DESCRIPTION_LENGTH } from './store.constants.js';

// Invisible control characters other than a tab or a new line.
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F]/;

// Both boxes must be sent, so a half-sent form can never clear one by accident. An empty text
// clears it. The text is plain: it is stored as typed and never treated as HTML.
const plainText = (label, max, tidy) =>
  z
    .string({ message: `${label} must be text.` })
    .transform((value) => tidy(value.replace(/\r\n?/g, '\n')).trim())
    .refine((value) => value.length <= max, `${label} must be ${max} characters or fewer.`)
    .refine((value) => !CONTROL.test(value), `${label} has characters that cannot be used.`);

export const storeProfileSchema = z.strictObject({
  shortDescription: plainText('The short description', MAX_SHORT_DESCRIPTION_LENGTH, (value) =>
    value.replace(/\s+/g, ' ')
  ),
  about: plainText('The text about your store', MAX_ABOUT_LENGTH, (value) => value),
});
