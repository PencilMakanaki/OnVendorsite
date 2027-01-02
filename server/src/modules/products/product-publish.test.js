import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { RateLimitCounter } from '../../middleware/rate-limit.model.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Category } from '../catalog/category.model.js';
import { seedDefaultCategories } from '../catalog/category.seed.js';
import { Store } from '../stores/store.model.js';
import { MediaAsset } from '../media/media.model.js';
import { vendorWithStore } from '../branches/branch-test-helpers.js';
import { resetImages, uploaded } from '../media/media-test-helpers.js';
import { Product, ProductVariant } from './product.model.js';
import { library, post } from '../media/media-test-helpers.js';
import {
  SIZE_AND_COLOUR,
  created,
  formOf,
  fourVariants,
  productAt,
  products,
  published,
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
const step = (product, name) => products(tokens, `/${product.id}/${name}`, {});

describe('publishing', () => {
  it('gives the product a web address once, and can be asked twice', async () => {
    const product = await published(tokens);
    expect(product).toMatchObject({ status: 'published', canDelete: false, problems: {}, version: 2 });
    expect(product.slug).toMatch(/^red-running-shoe-[0-9a-f]{8}$/);
    expect((await step(product, 'publish')).body.data.product).toEqual(product);

    const renamed = (await save(product, { name: 'Blue shoe' })).body.data.product;
    await step(renamed, 'archive');
    const again = (await step(renamed, 'publish')).body.data.product;
    expect(again).toMatchObject({ name: 'Blue shoe', slug: product.slug, status: 'published' });
    expect(await actions()).toEqual([
      'product.created',
      'product.published',
      'product.updated',
      'product.archived',
      'product.published',
    ]);
  });

  it('refuses a product that is not complete, and says everything that is missing', async () => {
    const photo = await uploaded(tokens);
    const draft = await created(tokens, {
      description: '',
      categorySlug: '',
      condition: '',
      photoIds: [photo.id],
      options: SIZE_AND_COLOUR,
      variants: fourVariants({ active: false }),
    });
    const res = await step(draft, 'publish');
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('PRODUCT_INCOMPLETE');
    expect(res.body.error.fields).toEqual(draft.problems);
    expect(Object.keys(draft.problems).sort()).toEqual([
      'categorySlug',
      'condition',
      'description',
      'photosConfirmed',
      'variants',
    ]);
    expect((await productAt(tokens, `/${draft.id}`)).body.data.product.status).toBe('draft');
  });

  it('needs a price only for the combinations that are for sale', async () => {
    const variants = fourVariants();
    variants[0] = { ...variants[0], price: null };
    const draft = await created(tokens, { options: SIZE_AND_COLOUR, variants });
    expect(draft.problems.variants).toBe('Enter a price for every combination that is for sale.');
    variants[0].active = false;
    expect((await save(draft, { variants })).body.data.product.problems).not.toHaveProperty('variants');
  });

  it('is not possible yet for health products, subcategories included', async () => {
    const health = await Category.findOne({ slug: 'health-and-wellness' });
    const child = await Category.create({ name: 'Test vitamins', slug: 'test-vitamins', parentId: health._id });
    for (const { slug } of [health, child]) {
      const draft = await created(tokens, { categorySlug: slug });
      expect(draft.problems.categorySlug).toContain('cannot be published yet');
      const res = await step(draft, 'publish');
      expect(res.status).toBe(422);
      expect(res.body.error.fields).toHaveProperty('categorySlug');
    }
  });

  it('is undone when the audit record cannot be written', async () => {
    const photo = await uploaded(tokens);
    const draft = await created(tokens, { photoIds: [photo.id], photosConfirmed: true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(AuditLog, 'create').mockRejectedValue(new Error('no audit'));
    expect((await step(draft, 'publish')).status).toBe(500);
    expect((await productAt(tokens, `/${draft.id}`)).body.data.product).toEqual(draft);
    expect(await ProductVariant.countDocuments({ wasOnSale: true })).toBe(0);
  });
});

describe('changing a published product', () => {
  it('must leave it complete, or nothing at all is changed', async () => {
    const product = await published(tokens);
    for (const overrides of [
      { description: '' },
      { photoIds: [], photosConfirmed: false },
      { photosConfirmed: false },
      { categorySlug: 'health-and-wellness' },
      { name: 'Changed', variants: [variantBody({ price: null })] },
      { options: SIZE_AND_COLOUR, variants: fourVariants({ active: false }) },
    ]) {
      const res = await save(product, overrides);
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('PRODUCT_INCOMPLETE');
    }
    expect((await productAt(tokens, `/${product.id}`)).body.data.product).toEqual(product);
    expect(await ProductVariant.countDocuments()).toBe(1);
    expect(await actions()).toEqual(['product.created', 'product.published']);
  });

  it('keeps a combination that was on sale, and brings the same one back', async () => {
    const product = await published(tokens, { options: SIZE_AND_COLOUR, variants: fourVariants() });
    const onlyRed = (
      await save(product, {
        options: [SIZE_AND_COLOUR[0], { name: 'Colour', values: ['Red'] }],
        variants: fourVariants().filter(({ choices }) => choices[1] === 'Red'),
      })
    ).body.data.product;
    expect(onlyRed.variants).toHaveLength(2);
    expect(await ProductVariant.countDocuments({ retired: true, active: false, wasOnSale: true })).toBe(2);

    // In the other order and in capitals, it is still the same combination.
    const back = (
      await save(onlyRed, {
        options: [{ name: 'COLOUR', values: ['Blue', 'Red'] }, SIZE_AND_COLOUR[0]],
        variants: fourVariants().map((variant) => ({ ...variant, choices: [...variant.choices].reverse() })),
      })
    ).body.data.product;
    expect(back.variants.map(({ id }) => id)).toEqual(product.variants.map(({ id }) => id));
    expect(await ProductVariant.countDocuments()).toBe(4);
  });

  it('deletes a combination that was never for sale', async () => {
    const variants = fourVariants();
    variants[3].active = false;
    const product = await published(tokens, { options: SIZE_AND_COLOUR, variants });
    await save(product, { options: [], variants: [variantBody()] });
    expect(await ProductVariant.countDocuments({ retired: true })).toBe(3);
    expect(await ProductVariant.countDocuments()).toBe(4);
  });
});

describe('archiving and deleting', () => {
  it('deletes a draft with its prices, but never a product that was published', async () => {
    const draft = await created(tokens);
    expect((await step(draft, 'archive')).body.error.code).toBe('PRODUCT_IS_DRAFT');
    expect((await step(draft, 'remove')).status).toBe(200);
    expect(await ProductVariant.countDocuments()).toBe(0);
    expect((await productAt(tokens, `/${draft.id}`)).status).toBe(404);

    const product = await published(tokens);
    expect((await step(product, 'remove')).body.error.code).toBe('PRODUCT_WAS_PUBLISHED');
    expect((await step(product, 'archive')).body.data.product.status).toBe('archived');
    expect((await step(product, 'archive')).status).toBe(200);
    expect((await step(product, 'remove')).status).toBe(409);
    expect((await actions()).filter((action) => action === 'product.archived')).toHaveLength(1);
  });
});

describe('pictures used by products', () => {
  it('show it and cannot be deleted until no product uses them, archived ones included', async () => {
    const product = await published(tokens);
    const { id } = product.photos[0];
    await step(product, 'archive');
    expect((await library(tokens)).body.data.media[0].usedAs).toEqual(['product']);
    const res = await post(tokens, `/media/${id}/remove`, {});
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('by one of your products');

    const spare = await uploaded(tokens, 'Spare');
    const latest = (await productAt(tokens, `/${product.id}`)).body.data.product;
    expect((await save(latest, { photoIds: [spare.id] })).status).toBe(200);
    expect((await post(tokens, `/media/${id}/remove`, {})).status).toBe(200);
  });

  it('never leave a product pointing to a picture deleted at the same moment', async () => {
    const photo = await uploaded(tokens);
    const product = await created(tokens);
    await Promise.all([save(product, { photoIds: [photo.id] }), post(tokens, `/media/${photo.id}/remove`, {})]);
    const used = (await Product.findOne()).photos.length;
    expect(await MediaAsset.countDocuments()).toBe(used);
  });
});

describe('the list', () => {
  it('shows the main photo, the price range for sale, and the number of each status', async () => {
    const variants = fourVariants().map((variant, index) => ({ ...variant, price: 1000 + index, active: index > 0 }));
    const product = await published(tokens, { options: SIZE_AND_COLOUR, variants });
    await created(tokens, { name: 'Bag (large)' });
    const { data } = (await productAt(tokens)).body;
    expect(data).toMatchObject({ counts: { draft: 1, published: 1, archived: 0 }, total: 2, limit: 500 });
    expect(data.products.map(({ name }) => name)).toEqual(['Bag (large)', 'Red running shoe']);
    expect(data.products[1]).toMatchObject({
      photo: product.photos[0],
      priceFrom: 1001,
      priceTo: 1003,
      combinations: 3,
    });

    const found = async (query) => (await productAt(tokens, query)).body.data.products.map(({ name }) => name);
    expect(await found('?status=published')).toEqual(['Red running shoe']);
    expect(await found('?search=bag%20(')).toEqual(['Bag (large)']);
    expect(await found('?search=.*')).toEqual([]);
    expect((await productAt(tokens, '?status=gone')).status).toBe(400);
  });

  it('has twenty on a page', async () => {
    await Product.insertMany(Array.from({ length: 21 }, (_, i) => ({ storeId: store._id, name: `P${i}` })));
    const pages = [await productAt(tokens), await productAt(tokens, '?page=2')].map((res) => res.body.data);
    expect(pages.map((page) => page.products.length)).toEqual([20, 1]);
    expect(new Set(pages.flatMap((page) => page.products.map(({ id }) => id))).size).toBe(21);
  });
});
