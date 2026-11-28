import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { requireRole, requirePermission } from './authorize.js';
import { PERMISSIONS } from '../modules/users/permissions.js';

// A tiny app that pretends requireAuth has already run.
function appFor(user, ...guards) {
  const app = express();
  app.use((req, res, next) => {
    if (user) req.auth = { user };
    next();
  });
  app.get('/', ...guards, (req, res) => res.json({ ok: true }));
  return app;
}

const person = (role, permissions = []) => ({ role, permissions });

describe('requireRole', () => {
  it('allows a listed role and denies the others', async () => {
    const guard = requireRole('vendor');
    expect((await request(appFor(person('vendor'), guard)).get('/')).status).toBe(200);
    for (const role of ['customer', 'rider', 'agent', 'staff', 'admin']) {
      expect((await request(appFor(person(role), guard)).get('/')).status).toBe(403);
    }
  });

  it('accepts any of several roles', async () => {
    const guard = requireRole('staff', 'admin');
    expect((await request(appFor(person('staff'), guard)).get('/')).status).toBe(200);
    expect((await request(appFor(person('admin'), guard)).get('/')).status).toBe(200);
    expect((await request(appFor(person('vendor'), guard)).get('/')).status).toBe(403);
  });

  it('answers 401 when nobody is logged in', async () => {
    const res = await request(appFor(null, requireRole('vendor'))).get('/');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });
});

describe('requirePermission', () => {
  it('allows staff who hold the permission', async () => {
    const guard = requirePermission('vendors.approve');
    const res = await request(appFor(person('staff', ['vendors.approve']), guard)).get('/');
    expect(res.status).toBe(200);
  });

  it('denies staff without it, including an empty list', async () => {
    const guard = requirePermission('vendors.approve');
    expect((await request(appFor(person('staff', []), guard)).get('/')).status).toBe(403);
    expect(
      (await request(appFor(person('staff', ['vendors.view']), guard)).get('/')).status
    ).toBe(403);
  });

  it('needs every listed permission', async () => {
    const guard = requirePermission('payroll.view', 'payroll.run');
    const one = person('staff', ['payroll.view']);
    const both = person('staff', ['payroll.view', 'payroll.run']);
    expect((await request(appFor(one, guard)).get('/')).status).toBe(403);
    expect((await request(appFor(both, guard)).get('/')).status).toBe(200);
  });

  it('gives admins no automatic bypass', async () => {
    const reduced = PERMISSIONS.filter((permission) => permission !== 'payroll.run');
    const admin = person('admin', reduced);

    const run = await request(appFor(admin, requirePermission('payroll.run'))).get('/');
    expect(run.status).toBe(403);

    const view = await request(appFor(admin, requirePermission('vendors.view'))).get('/');
    expect(view.status).toBe(200);

    const full = person('admin', [...PERMISSIONS]);
    expect((await request(appFor(full, requirePermission('payroll.run'))).get('/')).status).toBe(
      200
    );
  });

  it('ignores permissions held by a role that cannot hold them', async () => {
    const tampered = person('customer', ['vendors.view']);
    const res = await request(appFor(tampered, requirePermission('vendors.view'))).get('/');
    expect(res.status).toBe(403);
  });

  it('answers 401 when nobody is logged in', async () => {
    const res = await request(appFor(null, requirePermission('vendors.view'))).get('/');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });
});

describe('both checks', () => {
  it('return the same generic body, and never name what was missing', async () => {
    const roleFailure = await request(appFor(person('customer'), requireRole('admin'))).get('/');
    const permissionFailure = await request(
      appFor(person('staff', []), requirePermission('payroll.run'))
    ).get('/');

    expect(roleFailure.status).toBe(403);
    expect(permissionFailure.status).toBe(403);
    expect(roleFailure.body).toEqual(permissionFailure.body);
    expect(roleFailure.body.error.code).toBe('FORBIDDEN');
    expect(JSON.stringify(roleFailure.body)).not.toContain('admin');
    expect(JSON.stringify(permissionFailure.body)).not.toContain('payroll');
  });

  it('refuse to be set up with unknown roles or permissions, or none at all', () => {
    expect(() => requireRole()).toThrow();
    expect(() => requireRole('superhero')).toThrow(/superhero/);
    expect(() => requirePermission()).toThrow();
    expect(() => requirePermission('vendor.approve')).toThrow(/vendor\.approve/);
    expect(() => requirePermission('vendors.approve')).not.toThrow();
  });
});