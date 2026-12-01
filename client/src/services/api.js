import { createApiClient } from './api-client.js';
import { resolveApiBase } from './api-config.js';

// The one client the whole storefront uses.
export const api = createApiClient({
  baseUrl: `${resolveApiBase(import.meta.env)}/api/v1`,
});