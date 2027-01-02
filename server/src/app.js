import express from 'express';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createInvitationsRouter } from './modules/invitations/invitation.routes.js';
import { createVendorRouter } from './modules/vendors/vendor.routes.js';
import { createReviewRouter } from './modules/review/review.routes.js';
import { createAgentRouter } from './modules/agent/agent.routes.js';
import { createPublicRouter } from './modules/catalog/category.routes.js';
import { showPublicImage } from './modules/media/media.controller.js';
import { securityHeaders } from './middleware/security-headers.js';
import { createCors } from './middleware/cors.js';
import { notFoundHandler, errorHandler } from './middleware/error-handler.js';

export function createApp(options = {}) {
  const app = express();

  app.disable('x-powered-by');
  if (env.trustProxy) app.set('trust proxy', env.trustProxy);

  app.use(securityHeaders(env.nodeEnv));
  // CORS answers browser preflight requests itself, before any session check
  // or rate limit.
  app.use(createCors(env.portalOrigins));
  // A product with 100 combinations and a long description needs more room than anything else.
  app.use('/api/v1/vendor/store/products', express.json({ limit: '200kb' }));
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  app.get('/api/v1/health', (req, res) => {
    const databaseConnected = mongoose.connection.readyState === 1;

    res.json({
      success: true,
      data: {
        status: 'ok',
        service: 'onvendorsite-api',
        database: databaseConnected ? 'connected' : 'disconnected',
        time: new Date().toISOString(),
      },
    });
  });

  const rateLimits = options.rateLimits ?? env.rateLimits;
  app.use('/api/v1/auth', createAuthRouter(rateLimits));
  app.use('/api/v1/invitations', createInvitationsRouter(rateLimits));
  app.use('/api/v1/vendor', createVendorRouter(rateLimits));
  app.use('/api/v1/review', createReviewRouter(rateLimits));
  app.use('/api/v1/agent', createAgentRouter(rateLimits));
  app.get('/api/v1/public/images/:key/:size', showPublicImage);
  app.use('/api/v1/public', createPublicRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}