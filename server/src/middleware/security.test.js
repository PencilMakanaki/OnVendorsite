import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createApp } from '../app.js';
import { DEFAULT_RATE_LIMITS } from '../config/rate-limits.js';
import { securityHeaders } from './security-headers.js';

const app = createApp();
const PORTAL = 'http://localhost:5173';
const EVIL = 'https://evil.example.com';

function expectHardened(res) {
  expect(res.headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none'");
  expect(res.headers['x-content-type-options']).toBe('nosniff');
  expect(res.headers['referrer-policy']).toBe('no-referrer');
  expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
  expect(res.headers['x-frame-options']).toBe('DENY');
  expect(res.headers['x-powered-by']).toBeUndefined();
}

describe('security headers', () => {
  it('sets the hardened headers on normal responses, and no HSTS outside production', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expectHardened(res);
    expect(res.headers['strict-transport-security']).toBeUndefined();
  });

  it('sets them on 404 and error responses too', async () => {
    const missing = await request(app).get('/api/v1/nope');
    expect(missing.status).toBe(404);
    expectHardened(missing);

    const broken = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(broken.status).toBe(400);
    expect(broken.body.error.code).toBe('INVALID_JSON');
    expectHardened(broken);
  });

  it('enables HSTS only in production', async () => {
    const build = (nodeEnv) => {
      const mini = express();
      mini.use(securityHeaders(nodeEnv));
      mini.get('/', (req, res) => res.json({ ok: true }));
      return mini;
    };

    const production = await request(build('production')).get('/');
    expect(production.headers['strict-transport-security']).toBe(
      'max-age=31536000; includeSubDomains'
    );

    const development = await request(build('development')).get('/');
    expect(development.headers['strict-transport-security']).toBeUndefined();
  });
});

describe('CORS', () => {
  it('allows a portal origin with credentials and exposes Retry-After', async () => {
    const res = await request(app).get('/api/v1/health').set('Origin', PORTAL);
    expect(res.headers['access-control-allow-origin']).toBe(PORTAL);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers['access-control-expose-headers']).toContain('Retry-After');
    expect(res.headers.vary).toContain('Origin');
  });

  it('gives a disallowed origin no CORS headers', async () => {
    const res = await request(app).get('/api/v1/health').set('Origin', EVIL);
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('gives requests with no Origin no CORS headers', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('never answers with a wildcard', async () => {
    for (const origin of [PORTAL, EVIL, 'null', undefined]) {
      let req = request(app).get('/api/v1/health');
      if (origin) req = req.set('Origin', origin);
      const res = await req;
      expect(res.headers['access-control-allow-origin']).not.toBe('*');
    }
  });

  it('answers a preflight for a portal origin', async () => {
    const res = await request(app)
      .options('/api/v1/auth/login')
      .set('Origin', PORTAL)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,x-csrf-token,x-portal');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(PORTAL);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers['access-control-allow-methods']).toContain('POST');
    const allowed = res.headers['access-control-allow-headers'].toLowerCase();
    for (const name of ['content-type', 'x-csrf-token', 'x-portal']) {
      expect(allowed).toContain(name);
    }
    expect(res.headers['access-control-max-age']).toBe('600');
  });

  it('answers a preflight for a disallowed origin without CORS headers', async () => {
    const res = await request(app)
      .options('/api/v1/auth/login')
      .set('Origin', EVIL)
      .set('Access-Control-Request-Method', 'POST');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['access-control-allow-methods']).toBeUndefined();
  });

  it('answers preflights before any rate limiting', async () => {
    // This file never connects to the database. If a preflight reached the rate
    // limiter, it would try to count in the database, hang and fail with a 500.
    const strict = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, login: { windowSeconds: 900, max: 1 } },
    });

    for (let n = 1; n <= 3; n += 1) {
      const res = await request(strict)
        .options('/api/v1/auth/login')
        .set('Origin', PORTAL)
        .set('Access-Control-Request-Method', 'POST');
      expect(res.status).toBe(204);
    }
  });
});