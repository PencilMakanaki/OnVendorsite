import { z } from 'zod';

export const DECISIONS = Object.freeze(['approve', 'request_changes', 'reject']);
export const MAX_MESSAGE_LENGTH = 1000;

// The message is required unless the decision is to approve, and refused then (decision 134).
export const decisionSchema = z
  .strictObject({
    decision: z.enum(DECISIONS, { message: 'Choose approve, request changes or reject.' }),
    message: z
      .string({ message: 'The message must be text.' })
      .trim()
      .min(1, 'The message must be text.')
      .max(MAX_MESSAGE_LENGTH, `The message can be at most ${MAX_MESSAGE_LENGTH} characters.`)
      .optional(),
  })
  .refine((value) => value.decision !== 'approve' || !value.message, {
    path: ['message'],
    message: 'A message is only sent when you request changes or reject.',
  })
  .refine((value) => value.decision === 'approve' || Boolean(value.message), {
    path: ['message'],
    message: 'Write a message to the applicant explaining why.',
  });