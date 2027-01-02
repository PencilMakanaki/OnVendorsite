import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../../app.js';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { DEFAULT_RATE_LIMITS } from '../../config/rate-limits.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { getImageStore } from '../../providers/images/index.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Store } from '../stores/store.model.js';
import { vendorWithStore } from '../branches/branch-test-helpers.js';
import { app, call, makeUser, sessionFor } from '../vendors/application-test-helpers.js';
import { makeReviewer } from '../vendors/review-test-helpers.js';
import { MediaAsset } from './media.model.js';
import {
  imageFileCount,
  jpeg,
  library,
  phonePhoto,
  post,
  resetImages,
  upload,
  uploaded,
} from './media-test-helpers.js';

const MODELS = [User, Session, AuditLog, Store, MediaAsset, RateLimitCounter];
let tokens;
let store;

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  for (const model of MODELS) await model.syncIndexes();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  for (const model of MODELS) await model.collection.deleteMany({});
  await resetImages();
  ({ tokens, store } = await vendorWithStore());
});

afterAll(async () => {
  await resetImages();
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const actions = async () => (await AuditLog.find().sort({ _id: 1 })).map((entry) => entry.action);
const ownStore = async () => (await call(tokens, 'get', '/vendor/store')).body.data.store;

// Fills the library up to a number of pictures, without files.
async function fillLibrary(count) {
  const { _id, imageKey, ...copy } = (await MediaAsset.findOne()).toObject();
  await MediaAsset.insertMany(
    Array.from({ length: count - 1 }, (_, i) => ({ ...copy, imageKey: String(i).padStart(32, '0') }))
  );
}

describe('uploading a picture', () => {
  it('keeps three copies that anyone can open, without the hidden details', async () => {
    const res = await upload(tokens, await phonePhoto(), '  A red   shoe, side view ');
    expect(res.status).toBe(201);
    const { picture } = res.body.data;
    expect(picture).toMatchObject({
      description: 'A red shoe, side view',
      width: 800,
      height: 1200,
      source: 'upload',
      usedAs: [],
    });
    expect((await library(tokens)).body.data).toEqual({ media: [picture], limit: 200, canEdit: true });
    expect(await imageFileCount()).toBe(3);

    for (const url of Object.values(picture.urls)) {
      const image = await request(app).get(url);
      expect(image.status).toBe(200);
      expect(image.headers['content-type']).toBe('image/webp');
      expect(image.headers['cache-control']).toBe('public, max-age=86400');
      expect(image.headers['x-content-type-options']).toBe('nosniff');
      expect((await sharp(image.body).metadata()).exif).toBeUndefined();
    }

    const [audit] = await AuditLog.find({ action: 'media.uploaded' });
    expect(audit).toMatchObject({ actorRole: 'vendor', targetType: 'media', targetId: picture.id });
    expect(audit.details).toMatchObject({ storeId: String(store._id), format: 'jpeg' });
    expect(JSON.stringify(audit)).not.toContain('red shoe');
  });

  it('refuses a missing or wrong description, and a wrong body, and keeps nothing', async () => {
    const file = await jpeg();
    for (const path of ['/media', '/media?description=%20', `/media?description=${'a'.repeat(251)}`, '/media?description=a&description=b', '/media?description=a&source=x']) {
      const res = await post(tokens, path, file, { contentType: 'application/octet-stream' });
      expect(res.status, path).toBe(400);
      expect(res.body.error.code, path).toBe('VALIDATION_FAILED');
    }
    expect((await upload(tokens, file, 'A', { contentType: 'image/jpeg' })).status).toBe(415);
    for (const [buffer, status, code] of [
      [Buffer.from('not a picture'), 400, 'INVALID_PICTURE'],
      [await jpeg(300, 100), 400, 'PICTURE_TOO_SMALL'],
      [Buffer.alloc(8 * 1024 * 1024 + 1, 1), 413, 'PAYLOAD_TOO_LARGE'],
    ]) {
      const res = await upload(tokens, buffer);
      expect(res.status, code).toBe(status);
      expect(res.body.error.code).toBe(code);
    }
    expect(await MediaAsset.countDocuments()).toBe(0);
    expect(await imageFileCount()).toBe(0);
    expect(await actions()).toEqual([]);
  });

  it('allows 200 pictures and no more, even when two arrive at once', async () => {
    await uploaded(tokens);
    await fillLibrary(199);
    const file = await jpeg();
    const results = await Promise.all([upload(tokens, file), upload(tokens, file)]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect((await upload(tokens, file)).body.error.code).toBe('MEDIA_LIMIT');
    expect(await MediaAsset.countDocuments()).toBe(200);
    expect(await imageFileCount()).toBe(6);
  });

  it('keeps no files and no record when the audit or the storage fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    expect((await upload(tokens, await jpeg())).status).toBe(500);
    vi.spyOn(getImageStore(), 'save').mockRejectedValueOnce(new Error('disk full'));
    expect((await upload(tokens, await jpeg())).status).toBe(500);
    expect(await MediaAsset.countDocuments()).toBe(0);
    expect(await imageFileCount()).toBe(0);
  });
});

describe('describing and deleting', () => {
  it('changes a description, and audits only a real change, without its text', async () => {
    const { id } = await uploaded(tokens, 'Old words');
    const res = await post(tokens, `/media/${id}`, { description: 'New words' });
    expect(res.body.data.picture.description).toBe('New words');
    await post(tokens, `/media/${id}`, { description: 'New words' });
    expect(await actions()).toEqual(['media.uploaded', 'media.described']);
    expect(JSON.stringify(await AuditLog.find())).not.toMatch(/words/);
    for (const body of [{}, { description: '' }, { description: 'A', source: 'x' }]) {
      expect((await post(tokens, `/media/${id}`, body)).status).toBe(400);
    }
  });

  it('deletes the record and every file', async () => {
    const { id, urls } = await uploaded(tokens);
    expect((await post(tokens, `/media/${id}/remove`, {})).status).toBe(200);
    expect(await imageFileCount()).toBe(0);
    expect((await request(app).get(urls.small)).status).toBe(404);
    expect((await post(tokens, `/media/${id}/remove`, {})).status).toBe(404);
    expect(await actions()).toEqual(['media.uploaded', 'media.deleted']);
  });

  it('still deletes the record when the files cannot be deleted, and logs it', async () => {
    const { id } = await uploaded(tokens);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(getImageStore(), 'remove').mockRejectedValueOnce(new Error('locked'));
    expect((await post(tokens, `/media/${id}/remove`, {})).status).toBe(200);
    expect(await MediaAsset.countDocuments()).toBe(0);
    expect(errors).toHaveBeenCalled();
  });

  it('keeps the picture and its files when the audit record cannot be written', async () => {
    const { id } = await uploaded(tokens);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit down'));
    expect((await post(tokens, `/media/${id}/remove`, {})).status).toBe(500);
    expect(await MediaAsset.countDocuments()).toBe(1);
    expect(await imageFileCount()).toBe(3);
  });
});

describe('the logo and the banner', () => {
  it('are chosen from the library, shown with the store, and can be taken away', async () => {
    const a = await uploaded(tokens, 'Our sign');
    const res = await post(tokens, '/logo', { mediaId: a.id });
    expect(res.status).toBe(200);
    const { id, description, width, height, urls } = a;
    expect(res.body.data.store.logo).toEqual({ id, description, width, height, urls });

    await post(tokens, '/banner', { mediaId: a.id, position: 'top' });
    expect(await ownStore()).toMatchObject({ logo: { id }, banner: { id, position: 'top' } });
    expect((await library(tokens)).body.data.media[0].usedAs).toEqual(['logo', 'banner']);

    await post(tokens, '/banner', { mediaId: a.id, position: 'bottom' });
    await post(tokens, '/banner', { mediaId: a.id, position: 'bottom' });
    await post(tokens, '/logo', { mediaId: null });
    await post(tokens, '/banner', { mediaId: null });
    expect(await ownStore()).toMatchObject({ logo: null, banner: null });
    expect((await Store.findById(store._id)).bannerPosition).toBeUndefined();
    expect((await actions()).slice(1)).toEqual([
      'store.logo_changed',
      'store.banner_changed',
      'store.banner_changed',
      'store.logo_changed',
      'store.banner_changed',
    ]);
  });

  it('protect a picture from being deleted, and say where it is used', async () => {
    const { id } = await uploaded(tokens);
    await post(tokens, '/logo', { mediaId: id });
    await post(tokens, '/banner', { mediaId: id, position: 'middle' });
    const res = await post(tokens, `/media/${id}/remove`, {});
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'PICTURE_IN_USE' });
    expect(res.body.error.message).toContain('as your logo and as your banner');
    expect(await imageFileCount()).toBe(3);
  });

  it('never point to a picture that is being deleted at the same moment', async () => {
    for (let i = 0; i < 3; i += 1) {
      const { id } = await uploaded(tokens);
      const [chosen, removed] = await Promise.all([
        post(tokens, '/logo', { mediaId: id }),
        post(tokens, `/media/${id}/remove`, {}),
      ]);
      expect([[200, 409], [404, 200]]).toContainEqual([chosen.status, removed.status]);
      const { logoId } = await Store.findById(store._id);
      if (logoId) expect(await MediaAsset.exists({ _id: logoId })).not.toBeNull();
    }
  });

  it('refuse wrong requests', async () => {
    const { id } = await uploaded(tokens);
    for (const [path, body] of [
      ['/logo', {}],
      ['/logo', { mediaId: 'x' }],
      ['/logo', { mediaId: { $ne: null } }],
      ['/logo', { mediaId: id, position: 'top' }],
      ['/banner', { mediaId: id }],
      ['/banner', { mediaId: id, position: 'left' }],
    ]) {
      expect((await post(tokens, path, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await post(tokens, '/logo', { mediaId: String(new mongoose.Types.ObjectId()) })).status).toBe(404);
  });
});

describe('who can use the library', () => {
  const everyChange = (t, id) => [
    post(t, `/media/${id}`, { description: 'Mine now' }),
    post(t, `/media/${id}/remove`, {}),
    post(t, '/logo', { mediaId: id }),
    post(t, '/banner', { mediaId: id, position: 'top' }),
  ];

  it("answers not found for another vendor's picture and for badly formed ids", async () => {
    const other = await vendorWithStore();
    const theirs = await uploaded(other.tokens);
    for (const res of await Promise.all(everyChange(tokens, theirs.id))) expect(res.status).toBe(404);
    expect((await post(tokens, '/media/nope', { description: 'A' })).status).toBe(404);
    expect((await library(tokens)).body.data.media).toEqual([]);
    expect((await MediaAsset.findById(theirs.id)).description).toBe('A red shoe');
  });

  it('lets a suspended vendor look but change nothing', async () => {
    const { id } = await uploaded(tokens);
    await Store.updateOne({ _id: store._id }, { $set: { status: 'suspended' } });
    expect((await library(tokens)).body.data).toMatchObject({ canEdit: false, media: [{ id }] });
    for (const res of await Promise.all([upload(tokens, await jpeg()), ...everyChange(tokens, id)])) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('STORE_SUSPENDED');
    }
  });

  it('refuses vendors with no store, other roles, no login and a missing security token', async () => {
    const none = await sessionFor(await makeUser('vendor'));
    const staff = (await makeReviewer('staff', ['vendors.approve'])).tokens;
    const file = await jpeg();
    for (const t of [none, staff]) {
      expect((await library(t)).status).toBe(403);
      expect((await upload(t, file)).status).toBe(403);
    }
    expect((await library({ portal: 'vendor', access: 'x', refresh: 'x' })).status).toBe(401);
    expect((await upload(tokens, file, 'A', { csrf: null })).status).toBe(403);
    expect(await imageFileCount()).toBe(0);
  });

  it('limits how often pictures can be uploaded', async () => {
    const application = createApp({
      rateLimits: { ...DEFAULT_RATE_LIMITS, documentUpload: { windowSeconds: 3600, max: 2 } },
    });
    const file = await jpeg();
    const codes = [];
    for (let i = 0; i < 3; i += 1) codes.push((await upload(tokens, file, 'A', { application })).status);
    expect(codes).toEqual([201, 201, 429]);
  });

  it('answers not found for picture addresses that do not exist or try to escape', async () => {
    for (const path of [`${'a'.repeat(32)}/small`, '..%2F..%2F.env/small', `${'a'.repeat(32)}/..%2F..%2Fx`]) {
      expect((await request(app).get(`/api/v1/public/images/${path}`)).status, path).toBe(404);
    }
  });
});
