import { getImageStore } from '../../providers/images/index.js';
import { SIZE_NAMES } from './media.constants.js';

// What any page needs to show a picture.
export const toPicture = (asset) => ({
  id: String(asset._id),
  description: asset.description,
  width: asset.width,
  height: asset.height,
  urls: getImageStore().urls(asset.imageKey, SIZE_NAMES),
});

// Where the store uses a picture. Products join in 7.5.
export function usesOf(asset, store) {
  const uses = [];
  if (store.logoId?.equals(asset._id)) uses.push('logo');
  if (store.bannerId?.equals(asset._id)) uses.push('banner');
  return uses;
}

export const toVendorMedia = (asset, store) => ({
  ...toPicture(asset),
  bytes: asset.bytes,
  source: asset.source,
  uploadedAt: asset.createdAt,
  usedAs: usesOf(asset, store),
});
