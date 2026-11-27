import { parsePortalOrigins } from './portals.js';

const DEFAULT_PORT = 4000;

function readPort() {
  const raw = process.env.PORT;
  if (raw === undefined || raw === '') return DEFAULT_PORT;

  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT value "${raw}". Use a whole number from 1 to 65535.`);
  }
  return port;
}

function requireSetting(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required setting ${name}. Copy .env.example to .env and fill it in.`);
  }
  return value;
}

function readCodeSecret() {
  const secret = requireSetting('CODE_HMAC_SECRET');
  if (secret.length < 32 || secret.startsWith('replace-me')) {
    throw new Error('CODE_HMAC_SECRET must be a random value of at least 32 characters.');
  }
  return secret;
}

function readEmailProvider(nodeEnv) {
  const provider = process.env.EMAIL_PROVIDER || 'console';

  if (!['console', 'memory'].includes(provider)) {
    throw new Error(`Unknown EMAIL_PROVIDER "${provider}". Use "console".`);
  }
  if (nodeEnv === 'production') {
    throw new Error('No real email provider exists yet, so the server cannot run in production.');
  }
  if (provider === 'memory' && nodeEnv !== 'test') {
    throw new Error('The "memory" email provider is only for automated tests.');
  }
  return provider;
}

const nodeEnv = process.env.NODE_ENV || 'development';

export const env = {
  nodeEnv,
  port: readPort(),
  mongodbUri: requireSetting('MONGODB_URI'),
  codeHmacSecret: readCodeSecret(),
  emailProvider: readEmailProvider(nodeEnv),
  portalOrigins: parsePortalOrigins(process.env, nodeEnv),
  cookieSecure: nodeEnv === 'production',
};