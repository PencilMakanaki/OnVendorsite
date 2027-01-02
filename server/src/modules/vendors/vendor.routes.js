import { Router } from 'express';
import { register } from './vendor.controller.js';
import { create, show, saveSectionHandler } from './application.controller.js';
import { checksHandler } from './application-checks.controller.js';
import { history, submit, withdraw } from './application-status.controller.js';
import {
  listDocumentsHandler,
  loadEditableApplication,
  readFileBody,
  remove,
  requireKnownKind,
  upload,
} from './document.controller.js';
import * as branches from '../branches/branch.controller.js';
import * as media from '../media/media.controller.js';
import * as products from '../products/product.controller.js';
import { saveProfile, showStore } from '../stores/store.controller.js';
import { SECTIONS } from './application.constants.js';
import { requirePortal } from '../../middleware/portal.js';
import { requireAuth } from '../../middleware/require-auth.js';
import { requireRole } from '../../middleware/authorize.js';
import { requireActiveStore, requireOwnStore } from '../../middleware/require-active-store.js';
import { rateLimit } from '../../middleware/rate-limit.js';

export function createVendorRouter(rateLimits) {
  const router = Router();

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // Its own counter, with the same limits as customer registration (decision 102).
  router.post(
    '/register',
    rateLimit({ action: 'vendor-register', ...rateLimits.register }),
    register
  );

  // The application is always the signed-in vendor's own (decision 103). Saving uses POST
  // because CORS allows only GET and POST.
  const guards = [requirePortal, requireAuth, requireRole('vendor')];
  const saveLimit = rateLimit({ action: 'application-save', ...rateLimits.applicationSave });
  const uploadLimit = rateLimit({ action: 'document-upload', ...rateLimits.documentUpload });

  router.get('/application', ...guards, show);
  router.post('/application', ...guards, create);
  router.get('/application/checks', ...guards, checksHandler);
  router.get('/application/history', ...guards, history);
  router.post('/application/submit', saveLimit, ...guards, submit);
  router.post('/application/withdraw', saveLimit, ...guards, withdraw);
  for (const section of SECTIONS) {
    router.post(`/application/${section}`, saveLimit, ...guards, saveSectionHandler(section));
  }

  // Order matters: limit, sign-in, kind, editable application, and only then the file body
  // (decision 117).
  router.get('/application/documents', ...guards, listDocumentsHandler);
  router.post(
    '/application/documents/:kind',
    uploadLimit,
    ...guards,
    requireKnownKind,
    loadEditableApplication,
    readFileBody,
    upload
  );
  router.post(
    '/application/documents/:documentId/remove',
    uploadLimit,
    ...guards,
    loadEditableApplication,
    remove
  );

  // The vendor's own store, found from the session and never from an id (decision 154).
  const storeLimit = rateLimit({ action: 'store-save', ...rateLimits.applicationSave });
  router.get('/store', ...guards, showStore);
  router.post('/store/profile', storeLimit, ...guards, requireActiveStore, saveProfile);

  const branchLimit = rateLimit({ action: 'branch-save', ...rateLimits.applicationSave });
  const branchGuards = [branchLimit, ...guards, requireActiveStore];
  router.get('/store/branches', ...guards, branches.list);
  router.post('/store/branches', ...branchGuards, branches.add);
  router.post('/store/branches/:branchId', ...branchGuards, branches.update);
  router.post('/store/branches/:branchId/close', ...branchGuards, branches.close);
  router.post('/store/branches/:branchId/reopen', ...branchGuards, branches.reopen);
  router.post('/store/branches/:branchId/make-main', ...branchGuards, branches.makeMain);

  // Pictures. Order matters, as for documents: everything is checked before the file is read.
  const mediaLimit = rateLimit({ action: 'media-save', ...rateLimits.applicationSave });
  const mediaUploadLimit = rateLimit({ action: 'media-upload', ...rateLimits.documentUpload });
  const mediaGuards = [mediaLimit, ...guards, requireActiveStore];
  router.get('/store/media', ...guards, media.list);
  router.post(
    '/store/media',
    mediaUploadLimit,
    ...guards,
    requireActiveStore,
    media.checkBeforeUpload,
    readFileBody,
    media.upload
  );
  router.post('/store/media/:mediaId', ...mediaGuards, media.describe);
  router.post('/store/media/:mediaId/remove', ...mediaGuards, media.remove);
  router.post('/store/logo', ...mediaGuards, media.chooseLogo);
  router.post('/store/banner', ...mediaGuards, media.chooseBanner);

  const productLimit = rateLimit({ action: 'product-save', ...rateLimits.applicationSave });
  const productGuards = [productLimit, ...guards, requireActiveStore];
  router.get('/store/products', ...guards, requireOwnStore, products.list);
  router.get('/store/products/:productId', ...guards, requireOwnStore, products.show);
  router.post('/store/products', ...productGuards, products.create);
  router.post('/store/products/:productId', ...productGuards, products.update);
  router.post('/store/products/:productId/publish', ...productGuards, products.publish);
  router.post('/store/products/:productId/archive', ...productGuards, products.archive);
  router.post('/store/products/:productId/remove', ...productGuards, products.remove);

  return router;
}