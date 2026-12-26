import { Router } from 'express';
import { agents, assign, detail, list } from './review.controller.js';
import { reports } from './review-reports.js';
import { decide } from './review-decision.controller.js';
import { downloadForReviewer } from './review-documents.js';
import { requirePortal } from '../../middleware/portal.js';
import { requireAuth } from '../../middleware/require-auth.js';
import { requirePermission } from '../../middleware/authorize.js';
import { rateLimit } from '../../middleware/rate-limit.js';

// Used by both the staff and the admin portals: the permissions decide, not the portal, and
// there is no admin bypass (decisions 41 and 128).
export function createReviewRouter(rateLimits) {
  const router = Router();

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const guards = [requirePortal, requireAuth];
  const documentLimit = rateLimit({ action: 'review-document', ...rateLimits.applicationSave });

  router.get('/agents', ...guards, requirePermission('applications.assign'), agents);
  router.get('/applications', ...guards, requirePermission('applications.view'), list);
  router.get('/applications/:applicationId', ...guards, requirePermission('applications.view'), detail);
  router.get(
    '/applications/:applicationId/reports',
    ...guards,
    requirePermission('applications.view'),
    reports
  );
  router.post(
    '/applications/:applicationId/assign',
    ...guards,
    requirePermission('applications.assign'),
    assign
  );
  router.post(
    '/applications/:applicationId/decision',
    ...guards,
    requirePermission('vendors.approve'),
    decide
  );
  router.post(
    '/applications/:applicationId/documents/:documentId/download',
    documentLimit,
    ...guards,
    requirePermission('applications.view'),
    downloadForReviewer
  );

  return router;
}