import { Router } from 'express';
import { detail, list } from './agent.controller.js';
import { report } from './agent-report.controller.js';
import { guarantorContacts } from './agent-contacts.controller.js';
import { downloadForAgent } from './agent-documents.js';
import { requirePortal } from '../../middleware/portal.js';
import { requireAuth } from '../../middleware/require-auth.js';
import { requireRole } from '../../middleware/authorize.js';
import { rateLimit } from '../../middleware/rate-limit.js';

// For the agent portal only. An agent is limited by role and by "assigned to me", not by a
// permission list (decisions 123 and 129).
export function createAgentRouter(rateLimits) {
  const router = Router();

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const guards = [requirePortal, requireAuth, requireRole('agent')];
  const reportLimit = rateLimit({ action: 'agent-report', ...rateLimits.applicationSave });
  const contactLimit = rateLimit({ action: 'agent-guarantor-contacts', ...rateLimits.applicationSave });
  const documentLimit = rateLimit({ action: 'agent-document', ...rateLimits.applicationSave });

  router.get('/applications', ...guards, list);
  router.get('/applications/:applicationId', ...guards, detail);
  router.post('/applications/:applicationId/report', reportLimit, ...guards, report);
  router.post(
    '/applications/:applicationId/guarantor-contacts',
    contactLimit,
    ...guards,
    guarantorContacts
  );
  router.post(
    '/applications/:applicationId/documents/:documentId/download',
    documentLimit,
    ...guards,
    downloadForAgent
  );

  return router;
}