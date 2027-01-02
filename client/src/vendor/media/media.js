import { resolveApiBase } from '../../services/api-config.js';

export const MEDIA_PATH = '/store/media';
export const MEDIA_API = '/vendor/store/media';
export const loadMedia = (api) => api.get(MEDIA_API);

// In the shape fileProblem() wants. The server checks again and really opens the picture.
export const PICTURE_RULE = { label: 'The picture', formats: ['jpeg', 'png', 'webp'] };
// The server has its own copy of this number, and both must change together.
export const MAX_DESCRIPTION = 250;

export const CLOSED = ['NO_STORE', 'STORE_SUSPENDED', 'STORE_NOT_ACTIVE'];
export const LOST = ['NETWORK', 'TIMEOUT'];

// Our own API gives a path, and an outside picture service will give a full address.
export const pictureUrl = (url) => new URL(url, resolveApiBase(import.meta.env)).href;

export function descriptionProblem(text) {
  const { length } = text.trim();
  if (length === 0) return 'Describe what the picture shows';
  return length > MAX_DESCRIPTION
    ? `The description must be ${MAX_DESCRIPTION} characters or fewer. It has ${length}`
    : '';
}

const USES = { logo: 'your logo', banner: 'your banner', product: 'a product photo' };
export const USE_OPTIONS = [
  { value: 'logo', label: 'Used as the logo' },
  { value: 'banner', label: 'Used as the banner' },
  { value: 'product', label: 'Used by a product' },
  { value: 'none', label: 'Not used' },
];
export const describeUses = ({ usedAs }) => usedAs.map((use) => USES[use] ?? use).join(' and ');

// What to do before a used picture can be deleted.
export function howToFree({ usedAs }) {
  const shop = usedAs.filter((use) => use !== 'product').map((use) => USES[use] ?? use);
  return { shop: shop.join(' and '), product: usedAs.includes('product') };
}

export function filterMedia(media, { search, use }) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return media.filter(({ description, usedAs }) => {
    const text = description.toLowerCase();
    if (!words.every((word) => text.includes(word))) return false;
    if (!use) return true;
    return use === 'none' ? usedAs.length === 0 : usedAs.includes(use);
  });
}

// Sends a picture, and is honest about a lost connection: the server may have stored it without
// our hearing of it, so the real list is read first. Returns { picture }, { unsure: true } when
// nothing can be known, or { error }.
export async function uploadPicture(api, { file, description, media }) {
  const query = new URLSearchParams({ description: description.trim() });
  const result = await api.upload(`${MEDIA_API}?${query}`, file);
  if (result.ok) return { picture: result.data.picture };
  if (!LOST.includes(result.error?.code)) return { error: result.error };

  const latest = await loadMedia(api);
  if (!latest.ok) return { unsure: true };
  const known = new Set(media.map(({ id }) => id));
  const picture = latest.data.media.find(({ id }) => !known.has(id));
  if (picture) return { picture };
  return {
    error: {
      code: 'LOST',
      message:
        'The connection was lost or too slow, and the picture was not stored. ' +
        'Try again, or choose a smaller file.',
    },
  };
}
