import { env } from '../../config/env.js';
import { createConsoleEmailProvider } from './console.provider.js';
import { createMemoryEmailProvider } from './memory.provider.js';

let provider;

// The rest of the app only ever calls getEmailProvider().send({ to, subject, text }).
// A real provider is added here later without changing any other file.
export function getEmailProvider() {
  if (!provider) {
    provider =
      env.emailProvider === 'memory' ? createMemoryEmailProvider() : createConsoleEmailProvider();
  }
  return provider;
}