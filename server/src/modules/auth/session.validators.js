import { z } from 'zod';
import { emailField } from './auth.validators.js';

export const loginSchema = z.strictObject({
  email: emailField,
  password: z
    .string({ message: 'Password is required.' })
    .min(1, 'Password is required.')
    .max(1024, 'Password is too long.'),
});