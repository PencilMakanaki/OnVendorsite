import { z } from 'zod';
import { plainText } from '../../utils/plain-text.js';
import { MAX_ABOUT_LENGTH, MAX_SHORT_DESCRIPTION_LENGTH } from './store.constants.js';

// Both boxes must be sent, so a half-sent form can never clear one by accident. An empty text
// clears it.
export const storeProfileSchema = z.strictObject({
  shortDescription: plainText('The short description', MAX_SHORT_DESCRIPTION_LENGTH, (value) =>
    value.replace(/\s+/g, ' ')
  ),
  about: plainText('The text about your store', MAX_ABOUT_LENGTH),
});
