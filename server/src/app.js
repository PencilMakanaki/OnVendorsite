import express from 'express';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import { authRouter } from './modules/auth/auth.routes.js';
import { notFoundHandler, errorHandler } from './middleware/error-handler.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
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

  app.use('/api/v1/auth', authRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}