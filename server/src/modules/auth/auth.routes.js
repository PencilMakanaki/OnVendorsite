import { Router } from 'express';
import { register, verifyEmail, resendVerification } from './auth.controller.js';
import { login, refresh, logout, logoutAll, getSession } from './session.controller.js';
import { requirePortal } from '../../middleware/portal.js';
import { requireAuth } from '../../middleware/require-auth.js';

export const authRouter = Router();

// Responses here can contain account data and must never be cached.
authRouter.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

authRouter.post('/register', register);
authRouter.post('/verify-email', verifyEmail);
authRouter.post('/resend-verification', resendVerification);

authRouter.post('/login', requirePortal, login);
authRouter.post('/refresh', requirePortal, refresh);
authRouter.post('/logout', requirePortal, logout);
authRouter.get('/session', requirePortal, requireAuth, getSession);
authRouter.post('/logout-all', requirePortal, requireAuth, logoutAll);