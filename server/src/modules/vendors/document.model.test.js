import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { VendorDocument } from './document.model.js';

const newId = () => new mongoose.Types.ObjectId();
const key = () => [...Array(32)].map(() => Math.floor(Math.random() * 16).toString(16)).join('');
const HASH = 'a'.repeat(64);

function data(overrides = {}) {
  return {
    applicationId: newId(),
    vendorId: newId(),
    kind: 'cv',
    slot: 'cv',
    format: 'pdf',
    contentType: 'application/pdf',
    size: 1234,
    contentHash: HASH,
    storageKey: key(),
    ...overrides,
  };
}

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await VendorDocument.syncIndexes();
});

beforeEach(async () => {
  await VendorDocument.deleteMany({});
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

describe('the document record', () => {
  it('saves a valid record with a creation time and no file name', async () => {
    const saved = await VendorDocument.create(data());
    expect(saved.createdAt).toBeInstanceOf(Date);
    expect(saved.updatedAt).toBeUndefined();

    const paths = Object.keys(VendorDocument.schema.paths);
    for (const forbidden of ['name', 'filename', 'fileName', 'originalName', 'originalname']) {
      expect(paths).not.toContain(forbidden);
    }
  });

  it('allows one file per slot in an application, but not two', async () => {
    const applicationId = newId();
    await VendorDocument.create(data({ applicationId }));
    await expect(VendorDocument.create(data({ applicationId }))).rejects.toMatchObject({ code: 11000 });
  });

  it('allows the same slot in different applications', async () => {
    await VendorDocument.create(data());
    await expect(VendorDocument.create(data())).resolves.toBeDefined();
  });

  it('allows numbered slots for multi-file kinds, and only valid ones', async () => {
    const applicationId = newId();
    for (const slot of ['business_photo:1', 'business_photo:5']) {
      await expect(
        VendorDocument.create(
          data({ applicationId, kind: 'business_photo', slot, format: 'jpeg', contentType: 'image/jpeg' })
        )
      ).resolves.toBeDefined();
    }

    const bad = [
      { kind: 'business_photo', slot: 'business_photo:6' },
      { kind: 'business_photo', slot: 'business_photo' },
      { kind: 'cv', slot: 'cv:1' },
      { kind: 'cv', slot: 'business_photo:1' },
      { kind: 'selfie', slot: 'selfie' },
    ];
    for (const overrides of bad) {
      await expect(new VendorDocument(data(overrides)).validate(), JSON.stringify(overrides)).rejects.toThrow();
    }
  });

  it('refuses a wrong format, content type, size, hash or storage key', async () => {
    const bad = [
      { format: 'gif' },
      { contentType: 'text/html' },
      { size: 0 },
      { size: 8 * 1024 * 1024 + 1 },
      { contentHash: 'short' },
      { contentHash: 'G'.repeat(64) },
      { storageKey: '../escape' },
      { storageKey: 'A'.repeat(32) },
    ];
    for (const overrides of bad) {
      await expect(new VendorDocument(data(overrides)).validate(), JSON.stringify(overrides)).rejects.toThrow();
    }
  });

  it('never lets two records share one storage key', async () => {
    const storageKey = key();
    await VendorDocument.create(data({ storageKey }));
    await expect(VendorDocument.create(data({ storageKey }))).rejects.toMatchObject({ code: 11000 });
  });
});