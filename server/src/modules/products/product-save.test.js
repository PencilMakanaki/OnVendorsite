import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { seedDefaultCategories } from '../catalog/category.seed.js';
import { Store } from '../stores/store.model.js';
import { MediaAsset } from '../media/media.model.js';
import { vendorWithStore } from '../branches/branch-test-helpers.js';
import { resetImages, uploaded } from '../media/media-test-helpers.js';
import { Product, ProductVariant } from './product.model.js';
import { makeUser, sessionFor } from '../vendors/application-test-helpers.js';
import { makeReviewer } from '../vendors/review-test-helpers.js';
import {
  SIZE_AND_COLOUR,
  created,
  formOf,
  fourVariants,
  productAt,
  productBody,
  products,
  variantBody,
} from './product-test-helpers.js';

const MODELS = [User, Session, AuditLog, Store, MediaAsset, Product, ProductVariant, RateLimitCounter];
let tokens;
let store;

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  for (const model of MODELS) await model.syncIndexes();
  await seedDefaultCategories();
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

const actions = async () =>
  (await AuditLog.find({ targetType: 'product' }).sort({ _id: 1 })).map(({ action }) => action);
const save = (product, overrides) => products(tokens, `/${product.id}`, formOf(product, overrides));

describe('creating a product', () => {
  it('keeps an unfinished draft and says what publishing still needs', async () => {
    const res = await products(
      tokens,
      '',
      productBody({ description: '', categorySlug: '', condition: '', variants: [variantBody({ price: null })] })
    );
    expect(res.status).toBe(201);
    const { product } = res.body.data;
    expect(product).toMatchObject({ status: 'draft', version: 1, slug: null, canDelete: true, photos: [] });
    expect(Object.keys(product.problems).sort()).toEqual([
      'categorySlug',
      'condition',
      'description',
      'photoIds',
      'variants',
    ]);
    expect((await productAt(tokens, `/${product.id}`)).body.data).toEqual({ product, canEdit: true });
    expect(await actions()).toEqual(['product.created']);
  });

  it('keeps each combination with its exact price, stock code and order', async () => {
    const variants = fourVariants().map((variant, index) => ({
      ...variant,
      price: 149_999 + index,
      sku: `S-${index}`,
      active: index !== 3,
    }));
    const product = await created(tokens, { options: SIZE_AND_COLOUR, variants });
    expect(product.options).toEqual(SIZE_AND_COLOUR);
    expect(product.variants.map(({ id, ...variant }) => variant)).toEqual(variants);
  });

  it('has room for the largest product allowed', async () => {
    const values = (letter, count) =>
      Array.from({ length: count }, (_, i) => `${letter}${i}`.padEnd(50, 'x'));
    const options = [
      { name: 'a'.repeat(40), values: values('a', 5) },
      { name: 'b'.repeat(40), values: values('b', 5) },
      { name: 'c'.repeat(40), values: values('c', 4) },
    ];
    const variants = options[0].values.flatMap((a) =>
      options[1].values.flatMap((b) =>
        options[2].values.map((c) =>
          variantBody({ choices: [a, b, c], price: 100_000_000_000, sku: `${a[1]}${b[1]}${c[1]}`.padEnd(40, 'x') })
        )
      )
    );
    const product = await created(tokens, { description: '₦'.repeat(5000), options, variants });
    expect(product.variants).toHaveLength(100);
  });

  it("refuses an unknown category, another vendor's picture and a stock photo", async () => {
    const other = await vendorWithStore();
    const theirs = await uploaded(other.tokens);
    const stock = await uploaded(tokens);
    // The library has no stock photos until 7.7, so one is made by hand.
    await MediaAsset.collection.updateOne({ storeId: store._id }, { $set: { source: 'pexels' } });
    for (const [field, value] of [
      ['categorySlug', 'no-such-category'],
      ['photoIds', [theirs.id]],
      ['photoIds', [stock.id]],
      ['photoIds', ['a'.repeat(24)]],
    ]) {
      const res = await products(tokens, '', productBody({ [field]: value }));
      expect(res.status).toBe(400);
      expect(Object.keys(res.body.error.fields)).toEqual([field]);
    }
    expect(await Product.countDocuments()).toBe(0);
  });

  it('allows 500 products and no more, even when two arrive at once', async () => {
    await Product.insertMany(Array.from({ length: 499 }, (_, i) => ({ storeId: store._id, name: `P${i}` })));
    const results = await Promise.all([1, 2].map(() => products(tokens, '', productBody())));
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(results.find(({ status }) => status === 409).body.error.code).toBe('PRODUCT_LIMIT');
    expect(await Product.countDocuments()).toBe(500);
  });

  it('keeps nothing when the audit record cannot be written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(AuditLog, 'create').mockRejectedValue(new Error('no audit'));
    expect((await products(tokens, '', productBody())).status).toBe(500);
    expect(await Product.countDocuments()).toBe(0);
    expect(await ProductVariant.countDocuments()).toBe(0);
  });
});

describe('changing a draft', () => {
  it('audits which details changed, and every price with its old and new value', async () => {
    const product = await created(tokens);
    const res = await save(product, { name: 'Blue shoe', variants: [variantBody({ price: 2_000_001 })] });
    expect(res.status).toBe(200);
    expect(res.body.data.product).toMatchObject({ name: 'Blue shoe', version: 2 });
    expect(res.body.data.product.variants[0]).toMatchObject({ id: product.variants[0].id, price: 2_000_001 });

    const [, updated, priced] = await AuditLog.find({ targetType: 'product' }).sort({ _id: 1 }).lean();
    expect(updated).toMatchObject({ action: 'product.updated', details: { changed: 'name, combinations' } });
    expect(priced).toMatchObject({
      action: 'product.price_changed',
      details: { variantId: product.variants[0].id, from: 1_500_000, to: 2_000_001 },
    });
  });

  it('records nothing when nothing changed', async () => {
    const product = await created(tokens, { options: SIZE_AND_COLOUR, variants: fourVariants() });
    const res = await save(product);
    expect(res.status).toBe(200);
    expect(res.body.data.product).toEqual(product);
    expect(await actions()).toEqual(['product.created']);
  });

  it('refuses an old tab, and only one of two people saving at once wins', async () => {
    const product = await created(tokens);
    const results = await Promise.all(['First', 'Second'].map((name) => save(product, { name })));
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(results.find(({ status }) => status === 409).body.error.code).toBe('PRODUCT_CHANGED');
    const winner = results.find(({ status }) => status === 200).body.data.product;
    expect((await productAt(tokens, `/${product.id}`)).body.data.product).toEqual(winner);
  });

  it('deletes combinations that are no longer wanted, and keeps the others', async () => {
    const product = await created(tokens, { options: SIZE_AND_COLOUR, variants: fourVariants() });
    const res = await save(product, {
      options: [SIZE_AND_COLOUR[0], { name: 'Colour', values: ['Red'] }],
      variants: fourVariants().filter(({ choices }) => choices[1] === 'Red'),
    });
    expect(res.body.data.product.variants.map(({ id }) => id)).toEqual(
      [0, 2].map((index) => product.variants[index].id)
    );
    expect(await ProductVariant.countDocuments()).toBe(2);
  });

  it('needs a new confirmation date for other photos, but not for another order', async () => {
    const [a, b, c] = [await uploaded(tokens, 'A'), await uploaded(tokens, 'B'), await uploaded(tokens, 'C')];
    const first = await created(tokens, { photoIds: [a.id, b.id], photosConfirmed: true });
    expect(first.photosConfirmedAt).not.toBeNull();
    const moved = (await save(first, { photoIds: [b.id, a.id] })).body.data.product;
    expect(moved.photos.map(({ id }) => id)).toEqual([b.id, a.id]);
    expect(moved.photosConfirmedAt).toBe(first.photosConfirmedAt);
    const swapped = (await save(moved, { photoIds: [b.id, c.id] })).body.data.product;
    expect(swapped.photosConfirmedAt > first.photosConfirmedAt).toBe(true);
    const unsure = (await save(swapped, { photosConfirmed: false })).body.data.product;
    expect(unsure.problems).toHaveProperty('photosConfirmed');
    // There is nothing to confirm without photos.
    const none = (await save(unsure, { photoIds: [], photosConfirmed: true })).body.data.product;
    expect(none.photosConfirmedAt).toBeNull();
  });
});

describe('who can use products', () => {
  it("answers not found for another vendor's product and for badly formed ids", async () => {
    const other = await vendorWithStore();
    const theirs = await created(other.tokens);
    for (const id of [theirs.id, 'a'.repeat(24), 'nonsense']) {
      expect((await productAt(tokens, `/${id}`)).status).toBe(404);
      expect((await products(tokens, `/${id}`, formOf(theirs, { name: 'Mine' }))).status).toBe(404);
      for (const step of ['publish', 'archive', 'remove']) {
        expect((await products(tokens, `/${id}/${step}`, {})).status).toBe(404);
      }
    }
    expect((await productAt(tokens)).body.data.total).toBe(0);
    expect((await productAt(other.tokens, `/${theirs.id}`)).body.data.product).toEqual(theirs);
  });

  it('lets a suspended vendor look but change nothing', async () => {
    const product = await created(tokens);
    await Store.updateOne({ _id: store._id }, { status: 'suspended' });
    expect((await productAt(tokens)).body.data).toMatchObject({ canEdit: false, total: 1 });
    expect((await productAt(tokens, `/${product.id}`)).body.data.canEdit).toBe(false);
    expect((await products(tokens, '', productBody())).status).toBe(403);
    expect((await save(product, { name: 'New' })).status).toBe(403);
    expect((await products(tokens, `/${product.id}/remove`, {})).status).toBe(403);
    expect(await actions()).toEqual(['product.created']);
  });

  it('refuses vendors with no store, other roles, no login and a missing security token', async () => {
    const newVendor = await sessionFor(await makeUser('vendor'));
    expect((await productAt(newVendor)).status).toBe(403);
    expect((await products(newVendor, '', productBody())).status).toBe(403);
    const { tokens: staff } = await makeReviewer('staff', ['vendors.approve']);
    expect((await productAt(staff)).status).toBe(403);
    expect((await products(staff, '', productBody())).status).toBe(403);
    expect((await productAt({ portal: 'vendor', access: 'x', refresh: 'x' })).status).toBe(401);
    expect((await products(tokens, '', productBody(), { csrf: null })).status).toBe(403);
    expect(await Product.countDocuments()).toBe(0);
  });
});
