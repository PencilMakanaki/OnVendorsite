import { Router } from 'express';
import { create, list, revoke, accept } from './invitation.controller.js';
import { requirePortal } from '../../middleware/portal.js';
import { requireAuth } from '../../middleware/require-auth.js';
import { requireRole, requirePermission } from '../../middleware/authorize.js';
import { rateLimit } from '../../middleware/rate-limit.js';

export function createInvitationsRouter(rateLimits) {
  const router = Router();

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // Public: the person holding the invitation link.
  router.post(
    '/accept',
    rateLimit({ action: 'invitation-accept', ...rateLimits.invitationAccept }),
    accept
  );

  // Management. Each action has its own permission (decision 58).
  router.post('/', requirePortal, requireAuth, requireRole('staff', 'admin'), create);
  router.get('/', requirePortal, requireAuth, requirePermission('invitations.view'), list);
  router.post(
    '/:id/revoke',
    requirePortal,
    requireAuth,
    requirePermission('invitations.revoke'),
    revoke
  );

  return router;
}