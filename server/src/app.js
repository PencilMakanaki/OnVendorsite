import express from 'express';
import mongoose from 'mongoose';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');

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

  return app;
}