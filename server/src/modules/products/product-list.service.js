import { MediaAsset } from '../media/media.model.js';
import { publishProblems } from './product.checks.js';
import { PAGE_SIZE, PRODUCT_STATUSES } from './product.constants.js';
import { Product, ProductVariant } from './product.model.js';
import { toProductSummary, toVendorProduct } from './product.presenter.js';

export const currentVariants = (productId, session = null) =>
  ProductVariant.find({ productId, retired: false }).sort({ position: 1 }).session(session);

// The lowest and highest price for sale, for each product.
async function priceRanges(productIds) {
  const rows = await ProductVariant.aggregate([
    { $match: { productId: { $in: productIds }, retired: false, active: true } },
    {
      $group: {
        _id: '$productId',
        from: { $min: '$price' },
        to: { $max: '$price' },
        combinations: { $sum: 1 },
      },
    },
  ]);
  return new Map(rows.map((row) => [String(row._id), row]));
}

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The latest changed first.
export async function listProducts({ storeId, status, search, page }) {
  const filter = { storeId };
  if (status) filter.status = status;
  if (search) filter.name = new RegExp(escaped(search), 'i');

  const [total, products, groups] = await Promise.all([
    Product.countDocuments(filter),
    Product.find(filter)
      .sort({ updatedAt: -1, _id: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE),
    Product.aggregate([{ $match: { storeId } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);
  const [prices, photos] = await Promise.all([
    priceRanges(products.map((product) => product._id)),
    MediaAsset.find({ _id: { $in: products.map((product) => product.photos[0]).filter(Boolean) } }),
  ]);
  const photoById = new Map(photos.map((photo) => [String(photo._id), photo]));
  const counts = Object.fromEntries(PRODUCT_STATUSES.map((name) => [name, 0]));
  for (const { _id, count } of groups) counts[_id] = count;

  return {
    products: products.map((product) =>
      toProductSummary(product, {
        photo: photoById.get(String(product.photos[0])),
        prices: prices.get(String(product._id)),
      })
    ),
    counts,
    page,
    pageSize: PAGE_SIZE,
    total,
  };
}

// Returns null when this store has no such product.
export async function getProduct({ storeId, productId }) {
  const product = await Product.findOne({ _id: productId, storeId });
  if (!product) return null;
  const [variants, photos] = await Promise.all([
    currentVariants(product._id),
    MediaAsset.find({ _id: { $in: product.photos } }),
  ]);
  return toVendorProduct(product, {
    variants,
    photos,
    problems: await publishProblems(product, variants),
  });
}
