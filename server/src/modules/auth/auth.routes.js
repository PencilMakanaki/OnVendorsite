import { Router } from 'express';
import { register, verifyEmail, resendVerification } from './auth.controller.js';

export const authRouter = Router();

authRouter.post('/register', register);
authRouter.post('/verify-email', verifyEmail);
authRouter.post('/resend-verification', resendVerification);