import { createApiClient } from './api-client.js';
import { resolveApiBase } from './api-config.js';

// The one client the whole vendor portal uses (decision 144).
export const vendorApi = createApiClient({
  baseUrl: `${resolveApiBase(import.meta.env)}/api/v1`,
  portal: 'vendor',
});
