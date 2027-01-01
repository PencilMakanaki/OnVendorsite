import { readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { call } from '../vendors/application-test-helpers.js';

const IMAGES_DIR = join(tmpdir(), 'onvendorsite-test-images');
export const resetImages = () => rm(IMAGES_DIR, { recursive: true, force: true });

export async function imageFileCount() {
  try {
    const names = await readdir(IMAGES_DIR, { recursive: true });
    return names.filter((name) => String(name).endsWith('.webp')).length;
  } catch {
    return 0;
  }
}

// A real picture, one plain colour.
export const plain = (width, height, background = '#c40') =>
  sharp({ create: { width, height, channels: 3, background } });
export const jpeg = (width = 600, height = 400) => plain(width, height).jpeg().toBuffer();

// As a phone makes it: lying on its side, with the place it was taken.
export const phonePhoto = () =>
  plain(1200, 800)
    .jpeg()
    .withExif({
      IFD0: { Model: 'SecretPhone' },
      IFD3: { GPSLatitude: '6/1 30/1 0/1', GPSLatitudeRef: 'N' },
    })
    .withMetadata({ orientation: 6 })
    .toBuffer();

// "path" starts after /vendor/store.
export const post = (tokens, path, body, options) =>
  call(tokens, 'post', `/vendor/store${path}`, body, options);
export const library = (tokens) => call(tokens, 'get', '/vendor/store/media');

export const upload = (tokens, buffer, description = 'A red shoe', options = {}) =>
  post(tokens, `/media?description=${encodeURIComponent(description)}`, buffer, {
    contentType: 'application/octet-stream',
    ...options,
  });

export async function uploaded(tokens, description) {
  const res = await upload(tokens, await jpeg(), description);
  if (res.status !== 201) throw new Error(`Could not upload: ${JSON.stringify(res.body)}`);
  return res.body.data.picture;
}
