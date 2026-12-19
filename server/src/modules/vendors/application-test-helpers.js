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

// "path" starts after /api/v1. Pass { csrf: null } to leave the security token out.
export function call(tokens, method, path, body, { csrf = tokens.csrf } = {}) {
  let req = request(app)
    [method](`/api/v1${path}`)
    .set({ Origin: ORIGIN, 'X-Portal': tokens.portal })
    .set('Cookie', cookieHeader(tokens));
  if (method !== 'get' && csrf) req = req.set('X-CSRF-Token', csrf);
  return body === undefined ? req : req.send(body);
}