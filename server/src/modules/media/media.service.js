import { env } from '../../config/env.js';
import { getImageStore } from '../../providers/images/index.js';
import { newImageKey } from '../../providers/images/local-images.js';
import { Product } from '../products/product.model.js';
import { changeStore } from '../stores/store-change.js';
import { MediaAsset } from './media.model.js';
import { usesOf } from './media.presenter.js';
import { processImage } from './process-image.js';

// A failure is logged and never stops the request. It leaves files that nothing points to.
async function discard(imageKey) {
  try {
    await getImageStore().remove(imageKey);
  } catch (error) {
    console.error(`The files of a picture could not be deleted (${imageKey}):`, error.message);
  }
}

// Newest first.
export const listMedia = (storeId) => MediaAsset.find({ storeId }).sort({ createdAt: -1, _id: -1 });

// The ids of all pictures used by any product, archived ones included.
export const picturesInProducts = async (storeId, session = null) =>
  new Set((await Product.distinct('photos', { storeId }).session(session)).map(String));

export const isLibraryFull = async (storeId) =>
  (await MediaAsset.countDocuments({ storeId })) >= env.maxMediaPerStore;

const findOwn = (store, mediaId, session) =>
  MediaAsset.findOne({ _id: mediaId, storeId: store._id }).session(session);

// Returns { status: 'ok', asset, store } or
// { status: 'invalid' | 'too_big' | 'too_small' | 'limit' | 'not_active' }.
export async function addPicture({ vendor, description, buffer, ip }) {
  const picture = await processImage(buffer);
  if (picture.status !== 'ok') return picture;

  // The files go in first. They are deleted again if anything below fails.
  const imageKey = newImageKey();
  const { files, format } = picture;
  await getImageStore().save(
    imageKey,
    Object.fromEntries(Object.entries(files).map(([name, file]) => [name, file.data]))
  );

  let outcome;
  try {
    outcome = await changeStore({ vendor, ip }, async ({ store, session, audit }) => {
      const count = await MediaAsset.countDocuments({ storeId: store._id }).session(session);
      if (count >= env.maxMediaPerStore) return { status: 'limit' };

      const [asset] = await MediaAsset.create(
        [
          {
            storeId: store._id,
            description,
            source: 'upload',
            originalFormat: format,
            width: files.large.width,
            height: files.large.height,
            bytes: files.large.data.length,
            imageKey,
          },
        ],
        { session }
      );
      await audit('media.uploaded', 'media', asset._id, {
        storeId: String(store._id),
        format,
        size: buffer.length,
      });
      return { status: 'ok', asset, store };
    });
  } catch (error) {
    await discard(imageKey);
    throw error;
  }
  if (outcome.status !== 'ok') await discard(imageKey);
  return outcome;
}

// Returns { status: 'ok', asset, store } or { status: 'not_found' | 'not_active' }.
export function describePicture({ vendor, mediaId, data, ip }) {
  return changeStore({ vendor, ip }, async ({ store, session, audit }) => {
    const asset = await findOwn(store, mediaId, session);
    if (!asset) return { status: 'not_found' };
    if (asset.description !== data.description) {
      asset.description = data.description;
      await asset.save({ session });
      await audit('media.described', 'media', asset._id, { storeId: String(store._id) });
    }
    return { status: 'ok', asset, store };
  });
}

// Returns { status: 'ok' } or { status: 'in_use', uses } or { status: 'not_found' | 'not_active' }.
export async function removePicture({ vendor, mediaId, ip }) {
  const outcome = await changeStore({ vendor, ip }, async ({ store, session, audit }) => {
    const asset = await findOwn(store, mediaId, session);
    if (!asset) return { status: 'not_found' };
    const uses = usesOf(asset, store, await picturesInProducts(store._id, session));
    if (uses.length > 0) return { status: 'in_use', uses };

    await MediaAsset.deleteOne({ _id: asset._id }, { session });
    await audit('media.deleted', 'media', asset._id, { storeId: String(store._id) });
    return { status: 'ok', imageKey: asset.imageKey };
  });
  // Only after the record is really gone.
  if (outcome.status === 'ok') await discard(outcome.imageKey);
  return outcome;
}

// "mediaId" is null to take the logo away.
// Returns { status: 'ok' } or { status: 'not_found' | 'not_active' }.
export function setLogo({ vendor, data, ip }) {
  return changeStore({ vendor, ip }, async ({ store, session, audit }) => {
    if (data.mediaId && !(await findOwn(store, data.mediaId, session))) return { status: 'not_found' };
    if (String(store.logoId ?? '') === (data.mediaId ?? '')) return { status: 'ok' };
    store.logoId = data.mediaId ?? undefined;
    await store.save({ session });
    await audit('store.logo_changed', 'store', store._id, { mediaId: data.mediaId ?? 'none' });
    return { status: 'ok' };
  });
}

// "position" says which part of a tall picture to keep.
export function setBanner({ vendor, data, ip }) {
  return changeStore({ vendor, ip }, async ({ store, session, audit }) => {
    const { mediaId } = data;
    if (mediaId && !(await findOwn(store, mediaId, session))) return { status: 'not_found' };
    const position = mediaId ? data.position : undefined;
    if (String(store.bannerId ?? '') === (mediaId ?? '') && store.bannerPosition === position) {
      return { status: 'ok' };
    }
    store.bannerId = mediaId ?? undefined;
    store.bannerPosition = position;
    await store.save({ session });
    await audit('store.banner_changed', 'store', store._id, {
      mediaId: mediaId ?? 'none',
      ...(position ? { position } : {}),
    });
    return { status: 'ok' };
  });
}
