import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_FILE_BYTES, VaultError, createLocalVault, newStorageKey } from './local-vault.js';

const KEY = Buffer.alloc(32, 7);
const OTHER_KEY = Buffer.alloc(32, 9);

let dir;
let vault;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'vault-test-'));
  vault = createLocalVault({ dir, key: KEY });
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const pathOf = (storageKey) => join(dir, storageKey.slice(0, 2), `${storageKey}.bin`);
const SAMPLE = Buffer.concat([
  Buffer.from([0, 1, 2, 255, 254, 253]),
  Buffer.from('%PDF-1.7 a pretend identity document'),
  Buffer.alloc(3000, 0xab),
]);

describe('the document vault', () => {
  it('gives back exactly the bytes it was given, including binary data', async () => {
    const storageKey = newStorageKey();
    expect(await vault.put(storageKey, SAMPLE)).toEqual({ size: SAMPLE.length });
    expect((await vault.get(storageKey)).equals(SAMPLE)).toBe(true);
  });

  it('never keeps the original bytes on disk', async () => {
    const storageKey = newStorageKey();
    const plain = Buffer.from('SECRET-BANK-STATEMENT-'.repeat(60));
    await vault.put(storageKey, plain);

    const raw = await readFile(pathOf(storageKey));
    expect(raw.includes('SECRET-BANK')).toBe(false);
    expect(raw.length).toBeGreaterThan(plain.length);
  });

  it('stores the same bytes differently each time', async () => {
    const first = newStorageKey();
    const second = newStorageKey();
    await vault.put(first, SAMPLE);
    await vault.put(second, SAMPLE);
    expect((await readFile(pathOf(first))).equals(await readFile(pathOf(second)))).toBe(false);
  });

  it('cannot be read with a different key', async () => {
    const storageKey = newStorageKey();
    await vault.put(storageKey, SAMPLE);
    const stranger = createLocalVault({ dir, key: OTHER_KEY });
    await expect(stranger.get(storageKey)).rejects.toMatchObject({ code: 'UNREADABLE' });
  });

  it('detects a file that was changed on disk', async () => {
    const storageKey = newStorageKey();
    await vault.put(storageKey, SAMPLE);
    const raw = await readFile(pathOf(storageKey));
    raw[raw.length - 1] ^= 1;
    await writeFile(pathOf(storageKey), raw);
    await expect(vault.get(storageKey)).rejects.toMatchObject({ code: 'UNREADABLE' });
  });

  it('cannot read a file that was copied to another key', async () => {
    const original = newStorageKey();
    const copy = newStorageKey();
    await vault.put(original, SAMPLE);
    await mkdir(join(dir, copy.slice(0, 2)), { recursive: true });
    await copyFile(pathOf(original), pathOf(copy));
    await expect(vault.get(copy)).rejects.toMatchObject({ code: 'UNREADABLE' });
  });

  it('refuses keys that could name a path or are not 32 lowercase hex characters', async () => {
    const bad = ['', '../escape', 'A'.repeat(32), 'a'.repeat(31), 'g'.repeat(32), `${'a'.repeat(32)}/..`, null, 42];
    for (const storageKey of bad) {
      await expect(vault.put(storageKey, SAMPLE), String(storageKey)).rejects.toMatchObject({ code: 'INVALID_KEY' });
      await expect(vault.get(storageKey)).rejects.toMatchObject({ code: 'INVALID_KEY' });
      await expect(vault.delete(storageKey)).rejects.toMatchObject({ code: 'INVALID_KEY' });
    }
    expect(await readdir(dir)).toEqual([]);
  });

  it('says so when a file is missing, and deleting reports whether anything was removed', async () => {
    const storageKey = newStorageKey();
    await expect(vault.get(storageKey)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await vault.delete(storageKey)).toBe(false);

    await vault.put(storageKey, SAMPLE);
    expect(await vault.delete(storageKey)).toBe(true);
    await expect(vault.get(storageKey)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('refuses empty, non-buffer and oversized data', async () => {
    for (const data of [Buffer.alloc(0), 'text', null, undefined, new Uint8Array(4)]) {
      await expect(vault.put(newStorageKey(), data)).rejects.toMatchObject({ code: 'INVALID_DATA' });
    }
    await expect(vault.put(newStorageKey(), Buffer.alloc(MAX_FILE_BYTES + 1))).rejects.toMatchObject({
      code: 'TOO_LARGE',
    });
  });

  it('refuses to overwrite a file, and the first one is left intact', async () => {
    const storageKey = newStorageKey();
    await vault.put(storageKey, SAMPLE);
    await expect(vault.put(storageKey, Buffer.from('something else'))).rejects.toMatchObject({
      code: 'EXISTS',
    });
    expect((await vault.get(storageKey)).equals(SAMPLE)).toBe(true);
  });

  it('leaves only finished files behind', async () => {
    await Promise.all(Array.from({ length: 5 }, () => vault.put(newStorageKey(), SAMPLE)));
    const entries = await readdir(dir, { recursive: true });
    const files = entries.filter((name) => name.includes('.'));
    expect(files).toHaveLength(5);
    for (const name of files) expect(name.endsWith('.bin')).toBe(true);
  });

  it('makes random storage keys of 32 hex characters, all different', () => {
    const keys = new Set(Array.from({ length: 200 }, () => newStorageKey()));
    expect(keys.size).toBe(200);
    for (const storageKey of keys) expect(storageKey).toMatch(/^[a-f0-9]{32}$/);
  });

  it('refuses to be set up without a folder or a 32-byte key', () => {
    expect(() => createLocalVault({ key: KEY })).toThrow();
    expect(() => createLocalVault({ dir })).toThrow();
    expect(() => createLocalVault({ dir, key: Buffer.alloc(16) })).toThrow();
    expect(() => createLocalVault({ dir, key: 'not a buffer' })).toThrow();
    expect(new VaultError('X', 'y')).toBeInstanceOf(Error);
  });
});