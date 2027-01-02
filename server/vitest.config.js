import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));

const testUri = process.env.MONGODB_TEST_URI;

if (!testUri || !testUri.includes('_test')) {
  throw new Error(
    'MONGODB_TEST_URI is missing or its database name does not contain "_test". ' +
      'Refusing to run tests, to protect development data.'
  );
}

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 20000,
    env: {
      NODE_ENV: 'test',
      MONGODB_URI: testUri,
      CODE_HMAC_SECRET: 'test-only-secret-never-used-outside-automated-tests-0123456789',
      MFA_ENCRYPTION_KEY: Buffer.from('test-only-mfa-key-32-bytes-long!').toString('base64'),
      DATA_ENCRYPTION_KEY: Buffer.from('test-only-data-key-32-bytes-long').toString('base64'),
      DOCUMENT_ENCRYPTION_KEY: Buffer.from('test-only-doc-key-32-bytes-long!').toString('base64'),
      EMAIL_PROVIDER: 'memory',
      RATE_LIMIT_LOGIN_MAX: '100000',
      RATE_LIMIT_REGISTER_MAX: '100000',
      RATE_LIMIT_VERIFY_EMAIL_MAX: '100000',
      RATE_LIMIT_RESEND_VERIFICATION_MAX: '100000',
      RATE_LIMIT_FORGOT_PASSWORD_MAX: '100000',
      RATE_LIMIT_RESET_PASSWORD_MAX: '100000',
      RATE_LIMIT_MFA_MAX: '100000',
      RATE_LIMIT_INVITATION_ACCEPT_MAX: '100000',
      RATE_LIMIT_DOCUMENT_UPLOAD_MAX: '100000',
      RATE_LIMIT_APPLICATION_SAVE_MAX: '100000',
      MAX_BRANCHES_PER_STORE: '',
      MAX_MEDIA_PER_STORE: '',
      MAX_PRODUCTS_PER_STORE: '',
      // Empty means "use the default", so a value in .env can never leak into the tests
      // (decision 140).
      ORIGINS_STOREFRONT: '',
      ORIGINS_VENDOR: '',
      ORIGINS_ADMIN: '',
      ORIGINS_STAFF: '',
      ORIGINS_AGENT: '',
      ORIGINS_RIDER: '',
    },
  },
});