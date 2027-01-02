import mongoose from 'mongoose';
import { MAX_SLUG_LENGTH, SLUG_PATTERN } from '../stores/store.constants.js';
import {
  CONDITIONS,
  MAX_BRAND_LENGTH,
  MAX_CHOICE_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  MAX_OPTION_NAME_LENGTH,
  MAX_PRICE,
  MAX_SKU_LENGTH,
  MIN_PRICE,
  PRODUCT_STATUSES,
} from './product.constants.js';

const { ObjectId } = mongoose.Schema.Types;

const optionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, maxlength: MAX_OPTION_NAME_LENGTH },
    values: [{ type: String, required: true, maxlength: MAX_CHOICE_LENGTH }],
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    storeId: { type: ObjectId, ref: 'Store', required: true, immutable: true },
    name: { type: String, required: true, maxlength: MAX_NAME_LENGTH },
    description: { type: String, default: '', maxlength: MAX_DESCRIPTION_LENGTH },
    categorySlug: { type: String, default: '', maxlength: 80 },
    condition: { type: String, default: '', enum: ['', ...CONDITIONS] },
    brand: { type: String, default: '', maxlength: MAX_BRAND_LENGTH },
    // From the store's own library. The first is the main photo.
    photos: [{ type: ObjectId, ref: 'MediaAsset' }],
    // When the vendor last said that these photos show the real item.
    photosConfirmedAt: Date,
    options: { type: [optionSchema], default: [] },
    status: { type: String, required: true, enum: [...PRODUCT_STATUSES], default: 'draft' },
    // Given at the first publishing, and never changed after it.
    slug: { type: String, maxlength: MAX_SLUG_LENGTH, match: SLUG_PATTERN },
    publishedAt: Date,
    // Goes up with every change, so an old tab cannot overwrite newer work.
    version: { type: Number, required: true, default: 1 },
  },
  { timestamps: true }
);

productSchema.index({ storeId: 1, status: 1, updatedAt: -1 });
productSchema.index({ storeId: 1, photos: 1 });
productSchema.index(
  { slug: 1 },
  { unique: true, partialFilterExpression: { slug: { $type: 'string' } } }
);

const choiceSchema = new mongoose.Schema(
  {
    option: { type: String, required: true },
    value: { type: String, required: true },
  },
  { _id: false }
);

// One thing a customer can buy. A product without options has exactly one, without choices.
// Stock (Phase 8) and orders (Phase 9) will point to these.
const variantSchema = new mongoose.Schema(
  {
    productId: { type: ObjectId, ref: 'Product', required: true, immutable: true },
    storeId: { type: ObjectId, ref: 'Store', required: true, immutable: true },
    choices: { type: [choiceSchema], default: [] },
    // The choices in one comparable text (see combinations.js).
    choiceKey: { type: String, required: true, immutable: true },
    position: { type: Number, required: true },
    // Whole kobo, or null in an unfinished draft.
    price: {
      type: Number,
      default: null,
      min: MIN_PRICE,
      max: MAX_PRICE,
      validate: [(value) => value === null || Number.isInteger(value), 'A price is whole kobo.'],
    },
    sku: { type: String, default: '', maxlength: MAX_SKU_LENGTH },
    active: { type: Boolean, required: true, default: true },
    wasOnSale: { type: Boolean, required: true, default: false },
    // No longer one of the product's combinations, but kept because it was on sale.
    retired: { type: Boolean, required: true, default: false },
  },
  { timestamps: true }
);

variantSchema.index({ productId: 1, choiceKey: 1 }, { unique: true });

export const Product = mongoose.model('Product', productSchema);
export const ProductVariant = mongoose.model('ProductVariant', variantSchema);
