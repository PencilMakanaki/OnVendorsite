import { env } from '../../config/env.js';
import { getImageStore } from '../../providers/images/index.js';
import { failure } from '../../utils/api-response.js';
import { validateBody } from '../../utils/validate.js';
import { storeView } from '../stores/store.controller.js';
import { findStoreForVendor } from '../stores/store.service.js';
import { MAX_PIXELS, MIN_SIDE } from './media.constants.js';
import { toVendorMedia } from './media.presenter.js';
import {
  addPicture,
  describePicture,
  isLibraryFull,
  listMedia,
  picturesInProducts,
  removePicture,
  setBanner,
  setLogo,
} from './media.service.js';
import { bannerSchema, descriptionSchema, logoSchema } from './media.validators.js';

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const REFUSALS = {
  not_active: [403, 'STORE_NOT_ACTIVE', 'Your store is not active.'],
  not_found: [404, 'PICTURE_NOT_FOUND', 'We could not find that picture in your library.'],
  limit: [
    409,
    'MEDIA_LIMIT',
    `Your library can hold up to ${env.maxMediaPerStore} pictures. Delete one first.`,
  ],
  invalid: [400, 'INVALID_PICTURE', 'We could not open that picture. Upload a JPEG, PNG or WebP.'],
  too_big: [
    400,
    'PICTURE_TOO_BIG',
    `That picture is too big. It can have at most ${MAX_PIXELS / 1_000_000} million pixels.`,
  ],
  too_small: [
    400,
    'PICTURE_TOO_SMALL',
    `That picture is too small. Each side must be at least ${MIN_SIDE} pixels.`,
  ],
};

const USE_TEXT = {
  logo: 'as your logo',
  banner: 'as your banner',
  product: 'by one of your products',
};

function refuse(res, { status, uses }) {
  if (status === 'in_use') {
    const where = uses.map((use) => USE_TEXT[use]).join(' and ');
    return res
      .status(409)
      .json(failure('PICTURE_IN_USE', `This picture is used ${where}. Choose another there first.`));
  }
  const [code, name, message] = REFUSALS[status];
  return res.status(code).json(failure(name, message));
}

// A suspended vendor can still see the pictures, but "canEdit" is false.
export async function list(req, res) {
  const store = await findStoreForVendor(req.auth.user._id);
  if (!store) {
    return res
      .status(403)
      .json(failure('NO_STORE', 'You can do this after your vendor application is approved.'));
  }
  const [media, inProducts] = await Promise.all([
    listMedia(store._id),
    picturesInProducts(store._id),
  ]);
  res.status(200).json({
    success: true,
    data: {
      media: media.map((asset) => toVendorMedia(asset, store, inProducts)),
      limit: env.maxMediaPerStore,
      canEdit: store.status === 'active',
    },
  });
}

async function sendPicture(res, { asset, store }, status) {
  const picture = toVendorMedia(asset, store, await picturesInProducts(store._id));
  res.status(status).json({ success: true, data: { picture } });
}

// The handlers below run after requireActiveStore.

// The body is the file itself, so the description comes in the address. Both this and the limit
// are checked before the file is read, so a refused request never costs the upload.
export async function checkBeforeUpload(req, res, next) {
  const data = validateBody(descriptionSchema, { ...req.query }, res);
  if (!data) return undefined;
  if (await isLibraryFull(req.store._id)) return refuse(res, { status: 'limit' });
  req.pictureDescription = data.description;
  return next();
}

export async function upload(req, res) {
  const result = await addPicture({
    vendor: req.auth.user,
    description: req.pictureDescription,
    buffer: req.body,
    ip: req.ip,
  });
  if (result.status !== 'ok') return refuse(res, result);
  await sendPicture(res, result, 201);
}

export async function describe(req, res) {
  const { mediaId } = req.params;
  if (!OBJECT_ID.test(mediaId)) return refuse(res, { status: 'not_found' });
  const data = validateBody(descriptionSchema, req.body, res);
  if (!data) return;
  const result = await describePicture({ vendor: req.auth.user, mediaId, data, ip: req.ip });
  if (result.status !== 'ok') return refuse(res, result);
  await sendPicture(res, result, 200);
}

export async function remove(req, res) {
  const { mediaId } = req.params;
  const result = OBJECT_ID.test(mediaId)
    ? await removePicture({ vendor: req.auth.user, mediaId, ip: req.ip })
    : { status: 'not_found' };
  if (result.status !== 'ok') return refuse(res, result);
  res.status(200).json({ success: true, data: {} });
}

const chooser = (schema, change) =>
  async function choose(req, res) {
    const data = validateBody(schema, req.body, res);
    if (!data) return;
    const result = await change({ vendor: req.auth.user, data, ip: req.ip });
    if (result.status !== 'ok') return refuse(res, result);
    res.status(200).json({ success: true, data: { store: await storeView(req.auth.user._id) } });
  };

export const chooseLogo = chooser(logoSchema, setLogo);
export const chooseBanner = chooser(bannerSchema, setBanner);

// Open to everyone: shop pictures are public, and the long random key is the only way to find
// one. A picture never changes under its key, so browsers may keep it for a day.
export async function showPublicImage(req, res) {
  const data = await getImageStore().read(req.params.key, req.params.size);
  if (!data) return res.status(404).json(failure('NOT_FOUND', 'That picture was not found.'));
  res.set('Cache-Control', 'public, max-age=86400');
  res.type('image/webp').send(data);
}
