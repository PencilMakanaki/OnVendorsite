import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase } from './config/database.js';

async function start() {
  await connectDatabase();
  console.log('Database connected');

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`OnVendorsite API listening on port ${env.port} (${env.nodeEnv})`);
  });
}

start().catch((error) => {
  console.error('Server failed to start:', error.message);
  process.exit(1);
});