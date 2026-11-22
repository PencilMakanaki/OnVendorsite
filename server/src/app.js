import express from 'express';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');

  app.get('/api/v1/health', (req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ok',
        service: 'onvendorsite-api',
        time: new Date().toISOString(),
      },
    });
  });

  return app;
}