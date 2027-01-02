import { parsePortalOrigins } from './portals.js';
import { parseRateLimits } from './rate-limits.js';

const DEFAULT_PORT = 4000;
const DEFAULT_LOGIN_MAX_DELAY_SECONDS = 900;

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

// Keys that encrypt stored data: exactly 32 bytes written as base64. Every key must
// differ from every other secret, so losing one never exposes the others.
function readKey(name, usedValues) {
  const raw = requireSetting(name);
  const key = Buffer.from(raw, 'base64');
  if (raw.startsWith('replace-me') || key.length !== 32) {
    throw new Error(`${name} must be 32 random bytes written as base64.`);
  }
  if (usedValues.includes(raw)) {
    throw new Error(`${name} must not be the same value as another secret.`);
  }
  usedValues.push(raw);
  return key;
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

function readLoginMaxDelay() {
  const raw = process.env.LOGIN_MAX_DELAY_SECONDS;
  if (raw === undefined || raw === '') return DEFAULT_LOGIN_MAX_DELAY_SECONDS;

  const value = Number(raw);
  if (!Number.isInteger(value) || value < 15 || value > 86400) {
    throw new Error('LOGIN_MAX_DELAY_SECONDS must be a whole number from 15 to 86400.');
  }
  return value;
}

// How many of something one store can have.
function readStoreLimit(name, standard, highest) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return standard;

  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > highest) {
    throw new Error(`${name} must be a whole number from 1 to ${highest}.`);
  }
  return value;
}

// How many proxies sit between the internet and this server. Zero means none.
function readTrustProxy(nodeEnv) {
  const raw = process.env.TRUST_PROXY;
  if (raw === undefined || raw === '') {
    if (nodeEnv === 'production') {
      throw new Error(
        'Missing required setting TRUST_PROXY (number of proxies in front of the server). ' +
          'Without it every user would look like the same IP address.'
      );
    }
    return 0;
  }

  const hops = Number(raw);
  if (!Number.isInteger(hops) || hops < 1 || hops > 10) {
    throw new Error('TRUST_PROXY must be a whole number from 1 to 10.');
  }
  return hops;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const codeHmacSecret = readCodeSecret();
const usedSecrets = [codeHmacSecret];

export const env = {
  nodeEnv,
  port: readPort(),
  mongodbUri: requireSetting('MONGODB_URI'),
  codeHmacSecret,
  mfaEncryptionKey: readKey('MFA_ENCRYPTION_KEY', usedSecrets),
  dataEncryptionKey: readKey('DATA_ENCRYPTION_KEY', usedSecrets),
  documentEncryptionKey: readKey('DOCUMENT_ENCRYPTION_KEY', usedSecrets),
  emailProvider: readEmailProvider(nodeEnv),
  portalOrigins: parsePortalOrigins(process.env, nodeEnv),
  cookieSecure: nodeEnv === 'production',
  loginMaxDelaySeconds: readLoginMaxDelay(),
  maxBranchesPerStore: readStoreLimit('MAX_BRANCHES_PER_STORE', 20, 1000),
  maxMediaPerStore: readStoreLimit('MAX_MEDIA_PER_STORE', 200, 10000),
  maxProductsPerStore: readStoreLimit('MAX_PRODUCTS_PER_STORE', 500, 100000),
  trustProxy: readTrustProxy(nodeEnv),
  rateLimits: parseRateLimits(process.env),
};