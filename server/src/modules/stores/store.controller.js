import { findStoreForVendor } from './store.service.js';
import { toVendorStore } from './store.presenter.js';

// "store" is null until the vendor's application is approved.
export async function showStore(req, res) {
  const store = await findStoreForVendor(req.auth.user._id);
  res.status(200).json({ success: true, data: { store: store ? toVendorStore(store) : null } });
}
