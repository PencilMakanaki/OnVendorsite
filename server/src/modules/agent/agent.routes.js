import { Router } from 'express';
import { detail, list } from './agent.controller.js';
import { requirePortal } from '../../middleware/portal.js';
import { requireAuth } from '../../middleware/require-auth.js';
import { requireRole } from '../../middleware/authorize.js';

// For the agent portal only. An agent is limited by role and by "assigned to me", not by a
// permission list (decisions 123 and 129).
export function createAgentRouter() {
  const router = Router();

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const guards = [requirePortal, requireAuth, requireRole('agent')];

  router.get('/applications', ...guards, list);
  router.get('/applications/:applicationId', ...guards, detail);

  return router;
}