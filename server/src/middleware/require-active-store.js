import { failure } from '../utils/api-response.js';
import { findStoreForVendor } from '../modules/stores/store.service.js';

// Run after requireAuth and requireRole('vendor'). For looking, which a suspended vendor may
// still do. On success, req.store is the vendor's own store, whatever its status.
export async function requireOwnStore(req, res, next) {
  const store = await findStoreForVendor(req.auth.user._id);
  if (!store) {
    return res
      .status(403)
      .json(failure('NO_STORE', 'You can do this after your vendor application is approved.'));
  }
  req.store = store;
  return next();
}

// Run after requireAuth and requireRole('vendor'). Being able to log in is not enough to use
// the store features (decision 154). On success, req.store is the vendor's own store.
export async function requireActiveStore(req, res, next) {
  const store = await findStoreForVendor(req.auth.user._id);
  if (!store) {
    return res
      .status(403)
      .json(failure('NO_STORE', 'You can do this after your vendor application is approved.'));
  }
  if (store.status === 'suspended') {
    return res
      .status(403)
      .json(failure('STORE_SUSPENDED', 'Your store is suspended, so you cannot do this right now.'));
  }
  if (store.status !== 'active') {
    return res.status(403).json(failure('STORE_NOT_ACTIVE', 'Your store is not active.'));
  }
  req.store = store;
  return next();
}
