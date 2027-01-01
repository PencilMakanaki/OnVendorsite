import { failure } from '../../utils/api-response.js';
import { validateBody } from '../../utils/validate.js';
import { Category } from '../catalog/category.model.js';
import { MediaAsset } from '../media/media.model.js';
import { findStoreForVendor, saveStoreProfile } from './store.service.js';
import { toVendorStore } from './store.presenter.js';
import { storeProfileSchema } from './store.validators.js';

export async function storeView(vendorId) {
  const store = await findStoreForVendor(vendorId);
  if (!store) return null;
  const [category, logo, banner] = await Promise.all([
    Category.findOne({ slug: store.categorySlug }).select('name'),
    store.logoId ? MediaAsset.findById(store.logoId) : null,
    store.bannerId ? MediaAsset.findById(store.bannerId) : null,
  ]);
  return toVendorStore(store, { category, logo, banner });
}

// "store" is null until the vendor's application is approved.
export async function showStore(req, res) {
  res.status(200).json({ success: true, data: { store: await storeView(req.auth.user._id) } });
}

// Runs after requireActiveStore.
export async function saveProfile(req, res) {
  const data = validateBody(storeProfileSchema, req.body, res);
  if (!data) return;

  const result = await saveStoreProfile({ vendor: req.auth.user, data, ip: req.ip });
  // The store stopped being active after the first check.
  if (result.status === 'not_active') {
    return res.status(403).json(failure('STORE_NOT_ACTIVE', 'Your store is not active.'));
  }
  res.status(200).json({ success: true, data: { store: await storeView(req.auth.user._id) } });
}
