import { Router } from 'express';
import { register, verifyEmail, resendVerification } from './auth.controller.js';
import { login, refresh, logout, logoutAll, getSession } from './session.controller.js';
import { forgotPassword, resetPasswordHandler } from './password-reset.controller.js';
import { requirePortal } from '../../middleware/portal.js';
import { requireAuth, requireAuthOrPending } from '../../middleware/require-auth.js';
import { rateLimit } from '../../middleware/rate-limit.js';

// The limits are passed in so tests can use small ones.
export function createAuthRouter(rateLimits) {
  const router = Router();

  // Responses here can contain account data and must never be cached.
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/register', rateLimit({ action: 'register', ...rateLimits.register }), register);
  router.post(
    '/verify-email',
    rateLimit({ action: 'verify-email', ...rateLimits.verifyEmail }),
    verifyEmail
  );
  router.post(
    '/resend-verification',
    rateLimit({ action: 'resend-verification', ...rateLimits.resendVerification }),
    resendVerification
  );

  router.post(
    '/forgot-password',
    rateLimit({ action: 'forgot-password', ...rateLimits.forgotPassword }),
    forgotPassword
  );
  router.post(
    '/reset-password',
    rateLimit({ action: 'reset-password', ...rateLimits.resetPassword }),
    resetPasswordHandler
  );

  router.post(
    '/login',
    rateLimit({ action: 'login', ...rateLimits.login }),
    requirePortal,
    login
  );
  router.post('/refresh', requirePortal, refresh);
  router.post('/logout', requirePortal, logout);
  router.get('/session', requirePortal, requireAuthOrPending, getSession);
  router.post('/logout-all', requirePortal, requireAuth, logoutAll);

  return router;
}