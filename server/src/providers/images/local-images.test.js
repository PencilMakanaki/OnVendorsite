import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLocalImages, newImageKey } from './local-images.js';

let dir;
let images;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'images-test-'));
  images = createLocalImages({ dir });
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('the local picture store', () => {
  it('saves, gives addresses for, reads and removes the copies of a picture', async () => {
    const key = newImageKey();
    await images.save(key, { small: Buffer.from('s'), large: Buffer.from('l') });
    expect(images.urls(key, ['small', 'large'])).toEqual({
      small: `/api/v1/public/images/${key}/small`,
      large: `/api/v1/public/images/${key}/large`,
    });
    expect(String(await images.read(key, 'large'))).toBe('l');
    expect(await images.read(key, 'medium')).toBeNull();
    await images.remove(key);
    await images.remove(key);
    expect(await images.read(key, 'large')).toBeNull();
  });

  it('keeps nothing when one of the copies cannot be written', async () => {
    const key = newImageKey();
    await expect(images.save(key, { small: Buffer.from('s'), '../x': Buffer.from('x') })).rejects.toThrow();
    expect(await readdir(join(dir, key.slice(0, 2)))).toEqual([]);
  });

  it('can never be led outside its folder', async () => {
    for (const key of ['../../secret', '', 'A'.repeat(32), `${'a'.repeat(31)}/`]) {
      await expect(images.save(key, { small: Buffer.from('s') })).rejects.toThrow();
      await expect(images.remove(key)).rejects.toThrow();
      expect(await images.read(key, 'small')).toBeNull();
    }
    expect(await images.read('a'.repeat(32), '../../x')).toBeNull();
  });
});
