import { readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { createApp } from '../../app.js';
import { User } from '../users/user.model.js';
import { createSession } from '../auth/session.service.js';
import { csrfTokenFor } from '../auth/tokens.js';
import { hashPassword } from '../auth/password.service.js';

export const app = createApp();

const ORIGIN = 'http://localhost:5173';
let counter = 0;
let passwordHash;

export async function makeUser(role = 'vendor', overrides = {}) {
  counter += 1;
  passwordHash ??= await hashPassword('a-long-test-password');
  return User.create({
    email: `${role}${counter}@example.com`,
    firstName: 'Vee',
    lastName: 'Ndu',
    passwordHash,
    role,
    status: 'active',
    ...overrides,
  });
}

// A complete session made directly, so these tests do not repeat the login steps.
export async function sessionFor(user, portal = 'vendor') {
  const { session, accessToken, refreshToken } = await createSession({ user, portal });
  return {
    portal,
    access: accessToken,
    refresh: refreshToken,
    csrf: csrfTokenFor(String(session._id)),
  };
}

const cookieHeader = (tokens) =>
  `ovs_${tokens.portal}_access=${tokens.access}; ovs_${tokens.portal}_refresh=${tokens.refresh}`;

// "path" starts after /api/v1. Options: { csrf: null } leaves the security token out,
// { application } uses another app (for rate limit tests), { contentType } sets the type.
export function call(
  tokens,
  method,
  path,
  body,
  { csrf = tokens.csrf, application = app, contentType } = {}
) {
  let req = request(application)
    [method](`/api/v1${path}`)
    .set({ Origin: ORIGIN, 'X-Portal': tokens.portal })
    .set('Cookie', cookieHeader(tokens));
  if (method !== 'get' && csrf) req = req.set('X-CSRF-Token', csrf);
  if (contentType) req = req.set('Content-Type', contentType);
  return body === undefined ? req : req.send(body);
}

// Sends a file as the raw request body (decision 111).
export const upload = (tokens, kind, buffer, options = {}) =>
  call(tokens, 'post', `/vendor/application/documents/${kind}`, buffer, {
    contentType: 'application/octet-stream',
    ...options,
  });

// Pretend files with the right first bytes. A different seed gives different contents.
const filler = (seed, length = 2000) => Buffer.alloc(length, (seed % 250) + 1);
export const fake = {
  jpeg: (seed = 1) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), filler(seed)]),
  png: (seed = 1) =>
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
      Buffer.from('IHDR'),
      filler(seed),
    ]),
  pdf: (seed = 1) => Buffer.concat([Buffer.from('%PDF-1.7\n'), filler(seed)]),
};

// The test vault is a folder in the system temp area (see providers/storage/index.js).
export const VAULT_DIR = join(tmpdir(), 'onvendorsite-test-vault');
export const resetVault = () => rm(VAULT_DIR, { recursive: true, force: true });

export async function vaultFileCount() {
  try {
    const entries = await readdir(VAULT_DIR, { recursive: true });
    return entries.filter((name) => String(name).endsWith('.bin')).length;
  } catch {
    return 0;
  }
}