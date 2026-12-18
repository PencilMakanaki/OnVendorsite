import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.js';
import { createLocalVault } from './local-vault.js';

let vault;

// The one vault the app uses. Tests get a folder in the system temp area, so they never
// touch the real vault (server/storage/documents, ignored by Git).
export function getDocumentVault() {
  if (!vault) {
    const dir =
      env.nodeEnv === 'test'
        ? join(tmpdir(), 'onvendorsite-test-vault')
        : fileURLToPath(new URL('../../../storage/documents', import.meta.url));
    vault = createLocalVault({ dir, key: env.documentEncryptionKey });
  }
  return vault;
}