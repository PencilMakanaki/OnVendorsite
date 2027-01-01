import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.js';
import { createLocalImages } from './local-images.js';

let store;

// The one picture store the app uses. Tests get a folder in the system temp area, so they never
// touch the real one (server/storage/images, ignored by Git).
export function getImageStore() {
  store ??= createLocalImages({
    dir:
      env.nodeEnv === 'test'
        ? join(tmpdir(), 'onvendorsite-test-images')
        : fileURLToPath(new URL('../../../storage/images', import.meta.url)),
  });
  return store;
}
