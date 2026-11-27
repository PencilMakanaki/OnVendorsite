import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { DEFAULT_RATE_LIMITS, parseRateLimits } from '../config/rate-limits.js';
import { rateLimit } from './rate-limit.js';
import { RateLimitCounter } from './rate-limit.model.js';

function miniApp(routes) {
  const app = express();
  for (const [path, options] of Object.entries(routes)) {
    app.get(path, rateLimit(options), (req, res) => res.json({ ok: true }));
  }
  return app;
}

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await RateLimitCounter.syncIndexes();
});

beforeEach(async () => {
  await RateLimitCounter.deleteMany({});
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

describe('rate limit settings', () => {
  it('uses the approved defaults', () => {
    expect(parseRateLimits({})).toEqual(DEFAULT_RATE_LIMITS);
    expect(DEFAULT_RATE_LIMITS.login).toEqual({ windowSeconds: 900, max: 60 });
    expect(DEFAULT_RATE_LIMITS.register).toEqual({ windowSeconds: 3600, max: 20 });
    expect(DEFAULT_RATE_LIMITS.verifyEmail).toEqual({ windowSeconds: 900, max: 30 });
    expect(DEFAULT_RATE_LIMITS.resendVerification).toEqual({ windowSeconds: 3600, max: 10 });
  });

  it('lets the maximum be overridden from the environment', () => {
    const limits = parseRateLimits({ RATE_LIMIT_LOGIN_MAX: '5' });
    expect(limits.login).toEqual({ windowSeconds: 900, max: 5 });
    expect(limits.register).toEqual(DEFAULT_RATE_LIMITS.register);
  });

  it('rejects invalid overrides', () => {
    for (const value of ['0', 'abc', '1.5', '-3']) {
      expect(() => parseRateLimits({ RATE_LIMIT_REGISTER_MAX: value })).toThrow(
        /RATE_LIMIT_REGISTER_MAX/
      );
    }
  });
});

describe('rateLimit middleware', () => {
  it('allows the maximum, then answers 429 with a retry time', async () => {
    const base = Date.now();
    const app = miniApp({
      '/ping': { action: 'demo', windowSeconds: 60, max: 3, clock: () => base },
    });

    for (let n = 1; n <= 3; n += 1) {
      expect((await request(app).get('/ping')).status).toBe(200);
    }

    const blocked = await request(app).get('/ping');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(Number(blocked.headers['retry-after'])).toBeLessThanOrEqual(60);
    expect(blocked.body.error.retryAfterSeconds).toBe(Number(blocked.headers['retry-after']));
  });

  it('starts counting again in the next window', async () => {
    const base = Date.now();
    let offset = 0;
    const app = miniApp({
      '/ping': { action: 'demo', windowSeconds: 60, max: 2, clock: () => base + offset },
    });

    expect((await request(app).get('/ping')).status).toBe(200);
    expect((await request(app).get('/ping')).status).toBe(200);
    expect((await request(app).get('/ping')).status).toBe(429);

    offset = 61 * 1000;
    expect((await request(app).get('/ping')).status).toBe(200);
  });

  it('keeps a separate count for each action', async () => {
    const base = Date.now();
    const clock = () => base;
    const app = miniApp({
      '/a': { action: 'first', windowSeconds: 60, max: 1, clock },
      '/b': { action: 'second', windowSeconds: 60, max: 1, clock },
    });

    expect((await request(app).get('/a')).status).toBe(200);
    expect((await request(app).get('/a')).status).toBe(429);
    expect((await request(app).get('/b')).status).toBe(200);
  });

  it('stores only a keyed hash of the address', async () => {
    const base = Date.now();
    const app = miniApp({ '/ping': { action: 'demo', windowSeconds: 60, max: 5, clock: () => base } });
    await request(app).get('/ping');

    const doc = await RateLimitCounter.findOne().lean();
    expect(doc.key).toMatch(/^demo:[0-9a-f]{64}:\d+$/);
    expect(doc.key).not.toContain('127.0.0.1');
    expect(doc.key).not.toContain('::1');
    expect(doc.expireAt.getTime()).toBeGreaterThan(Date.now());
  });
});

describe('rate limits on the real routes', () => {
  const limits = {
    login: { windowSeconds: 900, max: 3 },
    register: { windowSeconds: 3600, max: 2 },
    verifyEmail: { windowSeconds: 900, max: 100000 },
    resendVerification: { windowSeconds: 3600, max: 100000 },
  };
  const headers = { Origin: 'http://localhost:5173', 'X-Portal': 'storefront' };

  it('limits login before any password work is done', async () => {
    const app = createApp({ rateLimits: limits });

    for (let n = 1; n <= 3; n += 1) {
      const res = await request(app).post('/api/v1/auth/login').set(headers).send({});
      expect(res.status).toBe(400);
    }

    const blocked = await request(app).post('/api/v1/auth/login').set(headers).send({});
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });

  it('limits registration', async () => {
    const app = createApp({ rateLimits: limits });

    for (let n = 1; n <= 2; n += 1) {
      const res = await request(app).post('/api/v1/auth/register').send({});
      expect(res.status).toBe(400);
    }

    const blocked = await request(app).post('/api/v1/auth/register').send({});
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});