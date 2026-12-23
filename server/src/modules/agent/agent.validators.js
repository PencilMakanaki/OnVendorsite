import { z } from 'zod';
import { MAX_NOTES_LENGTH, RECOMMENDATIONS } from './agent.constants.js';

const yesOrNo = (question) => z.boolean({ message: `Answer yes or no: ${question}` });

const checklist = z.strictObject({
  guarantorsContacted: yesOrNo('were both guarantors contacted?'),
  documentsReviewed: yesOrNo('were the documents reviewed?'),
  businessVisited: yesOrNo('was the business visited?'),
  productsInspected: yesOrNo('were the products inspected?'),
});

// Notes are required unless the recommendation is to approve (decision 130).
export const reportSchema = z
  .strictObject({
    recommendation: z.enum(RECOMMENDATIONS, {
      message: 'Choose approve, request changes or reject.',
    }),
    checklist,
    notes: z
      .string({ message: 'The notes must be text.' })
      .trim()
      .min(1, 'The notes must be text.')
      .max(MAX_NOTES_LENGTH, `The notes can be at most ${MAX_NOTES_LENGTH} characters.`)
      .optional(),
  })
  .refine((value) => value.recommendation === 'approve' || Boolean(value.notes), {
    path: ['notes'],
    message: 'Explain your recommendation in the notes.',
  });