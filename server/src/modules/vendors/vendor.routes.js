import { Router } from 'express';
import { register } from './vendor.controller.js';
import { rateLimit } from '../../middleware/rate-limit.js';

export function createVendorRouter(rateLimits) {
  const router = Router();

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // Its own counter, with the same limits as customer registration (decision 102).
  router.post(
    '/register',
    rateLimit({ action: 'vendor-register', ...rateLimits.register }),
    register
  );

  return router;
}