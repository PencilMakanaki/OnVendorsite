import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const KEY_PATTERN = /^[a-f0-9]{32}$/;
const SIZE_PATTERN = /^[a-z]{1,20}$/;

// Random, so nobody can guess the address of a picture.
export const newImageKey = () => randomBytes(16).toString('hex');

// Shop pictures in an ordinary folder, for development (decision 157). They are public, so
// they are not encrypted, and they never share a folder with the identity documents. Cloudinary
// replaces this before launch without changing the callers: they use only save, urls and remove.
export function createLocalImages({ dir }) {
  if (!dir || typeof dir !== 'string') throw new Error('createLocalImages needs a folder.');

  // The key is 32 lowercase hex characters, so it can never name a path outside the folder.
  function folderFor(key) {
    if (typeof key !== 'string' || !KEY_PATTERN.test(key)) throw new Error('Invalid image key.');
    return join(dir, key.slice(0, 2), key);
  }

  return {
    name: 'local',

    // "files" is { size name: buffer }. If one cannot be written, none are kept. Nothing points
    // to the picture until this has finished.
    async save(key, files) {
      const target = folderFor(key);
      await mkdir(target, { recursive: true });
      try {
        for (const [size, data] of Object.entries(files)) {
          if (!SIZE_PATTERN.test(size)) throw new Error('Invalid image size name.');
          await writeFile(join(target, `${size}.webp`), data, { flag: 'wx' });
        }
      } catch (error) {
        await rm(target, { recursive: true, force: true });
        throw error;
      }
    },

    // A path on our own API. A real provider gives full addresses.
    urls: (key, sizes) =>
      Object.fromEntries(sizes.map((size) => [size, `/api/v1/public/images/${key}/${size}`])),

    async remove(key) {
      await rm(folderFor(key), { recursive: true, force: true });
    },

    // Only for the local address above. Returns null when there is no such picture.
    async read(key, size) {
      if (!KEY_PATTERN.test(key) || !SIZE_PATTERN.test(size)) return null;
      try {
        return await readFile(join(folderFor(key), `${size}.webp`));
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },
  };
}
