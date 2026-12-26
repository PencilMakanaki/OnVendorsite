import { z } from 'zod';
import { FIELD } from '../vendors/application.constants.js';

export const REVEALABLE_FIELDS = Object.freeze(Object.values(FIELD));

export const REVEAL_REASONS = Object.freeze([
  'identity_check',
  'bank_check',
  'guarantor_contact',
  'fraud_review',
  'applicant_query',
]);

export const revealSchema = z.strictObject({
  field: z.enum(REVEALABLE_FIELDS, { message: 'Choose which value to reveal.' }),
  reason: z.enum(REVEAL_REASONS, { message: 'Choose a reason from the list.' }),
});