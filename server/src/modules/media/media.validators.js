import { z } from 'zod';
import { plainLine } from '../../utils/plain-text.js';
import { BANNER_POSITIONS } from '../stores/store.constants.js';
import { MAX_DESCRIPTION_LENGTH } from './media.constants.js';

export const descriptionSchema = z.strictObject({
  description: plainLine('The description', MAX_DESCRIPTION_LENGTH),
});

const mediaId = z
  .string({ message: 'Choose a picture from your library.' })
  .regex(/^[0-9a-f]{24}$/, 'Choose a picture from your library.')
  .nullable();

export const logoSchema = z.strictObject({ mediaId });

export const bannerSchema = z
  .strictObject({
    mediaId,
    position: z
      .enum(BANNER_POSITIONS, { message: 'Choose the top, the middle or the bottom.' })
      .optional(),
  })
  .refine((value) => value.mediaId === null || value.position, {
    path: ['position'],
    message: 'Choose the top, the middle or the bottom.',
  });
