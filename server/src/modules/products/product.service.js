import { randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import { Category } from '../catalog/category.model.js';
import { MediaAsset } from '../media/media.model.js';
import { slugFromName } from '../stores/slug.js';
import { changeStore } from '../stores/store-change.js';
import { publishProblems } from './product.checks.js';
import { currentVariants } from './product-list.service.js';
import { Product, ProductVariant } from './product.model.js';
import { choiceKeyOf, toChoices } from './combinations.js';

const DETAILS = ['name', 'description', 'categorySlug', 'condition', 'brand'];
const ids = (list) => list.map(String);
const sameMembers = (a, b) => a.length === b.length && a.every((item) => b.includes(item));
const plainOptions = (options) =>
  JSON.stringify(options.map(({ name, values }) => [name, [...values]]));

// Another vendor's product is simply not found.
function changeProduct({ vendor, productId, ip }, work) {
  return changeStore({ vendor, ip }, async ({ store, session, audit }) => {
    const product = await Product.findOne({ _id: productId, storeId: store._id }).session(session);
    if (!product) return { status: 'not_found' };
    return work({
      store,
      session,
      product,
      audit: (action, details = {}) =>
        audit(action, 'product', product._id, { storeId: String(store._id), ...details }),
    });
  });
}

// What can only be checked against the database, as { field: message }.
async function detailProblems({ store, session, data, product }) {
  const problems = {};
  if (data.categorySlug && data.categorySlug !== product?.categorySlug) {
    const found = await Category.exists({ slug: data.categorySlug, active: true }).session(session);
    if (!found) problems.categorySlug = 'Choose a category from the list.';
  }
  if (data.photoIds.length > 0) {
    // Only the vendor's own uploads: a stock photo never shows the real item (decision 158).
    const usable = await MediaAsset.countDocuments({
      _id: { $in: data.photoIds },
      storeId: store._id,
      source: 'upload',
    }).session(session);
    if (usable !== data.photoIds.length) {
      problems.photoIds = 'Choose pictures that you uploaded to your own library.';
    }
  }
  return problems;
}

// Puts the sent details on the product and returns the names of those that changed.
function applyDetails(product, data) {
  const changed = DETAILS.filter((field) => product[field] !== data[field]);
  for (const field of changed) product[field] = data[field];

  const before = ids(product.photos);
  if (before.join() !== data.photoIds.join()) {
    product.photos = data.photoIds;
    changed.push('photos');
  }
  // A new order of the same photos needs no new date. Any other change does. Without photos
  // there is nothing to confirm.
  if (!data.photosConfirmed || data.photoIds.length === 0) {
    if (product.photosConfirmedAt) changed.push('photosConfirmed');
    product.photosConfirmedAt = undefined;
  } else if (!product.photosConfirmedAt || !sameMembers(before, data.photoIds)) {
    product.photosConfirmedAt = new Date();
    changed.push('photosConfirmed');
  }

  if (plainOptions(product.options) !== plainOptions(data.options)) {
    product.options = data.options;
    changed.push('options');
  }
  return changed;
}

// Makes the stored combinations match the sent ones. A combination that is no longer wanted is
// deleted, or kept as retired when it was on sale, because orders can point to it.
// Returns { changed, prices: [{ variantId, from, to }] }.
async function applyVariants({ product, data, session }) {
  const stored = await ProductVariant.find({ productId: product._id }).session(session);
  const byKey = new Map(stored.map((variant) => [variant.choiceKey, variant]));
  const prices = [];
  const fresh = [];
  let changed = false;

  for (const [position, sent] of data.variants.entries()) {
    const choices = toChoices(data.options, sent.choices);
    const choiceKey = choiceKeyOf(choices);
    const values = { choices, position, price: sent.price, sku: sent.sku, active: sent.active };
    const variant = byKey.get(choiceKey);
    byKey.delete(choiceKey);

    if (!variant) {
      fresh.push({ productId: product._id, storeId: product.storeId, choiceKey, ...values });
      continue;
    }
    if (variant.price !== sent.price) {
      prices.push({ variantId: String(variant._id), from: variant.price, to: sent.price });
    }
    variant.set({ ...values, retired: false });
    if (variant.isModified()) {
      await variant.save({ session });
      changed = true;
    }
  }

  for (const variant of byKey.values()) {
    if (!variant.wasOnSale) await variant.deleteOne({ session });
    else if (!variant.retired) await variant.set({ retired: true, active: false }).save({ session });
    else continue;
    changed = true;
  }
  if (fresh.length > 0) await ProductVariant.insertMany(fresh, { session });
  return { changed: changed || fresh.length > 0, prices };
}

// From now on these combinations can be in someone's order.
const markOnSale = (product, session) =>
  ProductVariant.updateMany(
    { productId: product._id, retired: false, active: true },
    { $set: { wasOnSale: true } },
    { session }
  );

// Returns { status: 'ok', productId } or { status: 'not_active' | 'limit' } or
// { status: 'invalid', fields }.
export function createProduct({ vendor, data, ip }) {
  return changeStore({ vendor, ip }, async ({ store, session, audit }) => {
    const count = await Product.countDocuments({ storeId: store._id }).session(session);
    if (count >= env.maxProductsPerStore) return { status: 'limit' };
    const fields = await detailProblems({ store, session, data });
    if (Object.keys(fields).length > 0) return { status: 'invalid', fields };

    const product = new Product({ storeId: store._id, name: data.name });
    applyDetails(product, data);
    await product.save({ session });
    await applyVariants({ product, data, session });
    await audit('product.created', 'product', product._id, { storeId: String(store._id) });
    return { status: 'ok', productId: product._id };
  });
}

// Returns { status: 'ok', productId } or { status: 'not_active' | 'not_found' | 'outdated' } or
// { status: 'invalid' | 'incomplete', fields }.
export async function updateProduct({ vendor, productId, data, ip }) {
  // Thrown to undo everything when the changed product is no longer complete.
  class Incomplete extends Error {}
  let missing;
  try {
    return await changeProduct({ vendor, productId, ip }, async ({ store, session, product, audit }) => {
      if (product.version !== data.version) return { status: 'outdated' };
      const fields = await detailProblems({ store, session, data, product });
      if (Object.keys(fields).length > 0) return { status: 'invalid', fields };

      const changed = applyDetails(product, data);
      const variants = await applyVariants({ product, data, session });
      if (variants.changed) changed.push('combinations');

      if (product.status === 'published') {
        missing = await publishProblems(product, await currentVariants(product._id, session), session);
        if (Object.keys(missing).length > 0) throw new Incomplete();
        await markOnSale(product, session);
      }
      if (changed.length === 0) return { status: 'ok', productId: product._id };

      product.version += 1;
      await product.save({ session });
      await audit('product.updated', { changed: changed.join(', ') });
      for (const { variantId, from, to } of variants.prices) {
        // In kobo.
        await audit('product.price_changed', { variantId, from: from ?? 'none', to: to ?? 'none' });
      }
      return { status: 'ok', productId: product._id };
    });
  } catch (error) {
    if (error instanceof Incomplete) return { status: 'incomplete', fields: missing };
    throw error;
  }
}

// Publishing a published product, and archiving an archived one, is fine and changes nothing,
// so a request can safely be sent again after a lost connection.
// Returns { status: 'ok', productId } or { status: 'not_active' | 'not_found' } or
// { status: 'incomplete', fields }.
export function publishProduct({ vendor, productId, ip }) {
  return changeProduct({ vendor, productId, ip }, async ({ session, product, audit }) => {
    if (product.status === 'published') return { status: 'ok', productId: product._id };
    const variants = await currentVariants(product._id, session);
    const fields = await publishProblems(product, variants, session);
    if (Object.keys(fields).length > 0) return { status: 'incomplete', fields };

    product.slug ??= `${slugFromName(product.name, 'product')}-${randomBytes(4).toString('hex')}`;
    product.publishedAt ??= new Date();
    product.status = 'published';
    product.version += 1;
    await product.save({ session });
    await markOnSale(product, session);
    await audit('product.published');
    return { status: 'ok', productId: product._id };
  });
}

// Returns { status: 'ok', productId } or { status: 'not_active' | 'not_found' | 'is_draft' }.
export function archiveProduct({ vendor, productId, ip }) {
  return changeProduct({ vendor, productId, ip }, async ({ session, product, audit }) => {
    if (product.status === 'draft') return { status: 'is_draft' };
    if (product.status === 'published') {
      product.status = 'archived';
      product.version += 1;
      await product.save({ session });
      await audit('product.archived');
    }
    return { status: 'ok', productId: product._id };
  });
}

// Returns { status: 'ok' } or { status: 'not_active' | 'not_found' | 'was_published' }.
export function removeProduct({ vendor, productId, ip }) {
  return changeProduct({ vendor, productId, ip }, async ({ session, product, audit }) => {
    if (product.status !== 'draft') return { status: 'was_published' };
    await ProductVariant.deleteMany({ productId: product._id }, { session });
    await product.deleteOne({ session });
    await audit('product.deleted');
    return { status: 'ok' };
  });
}
