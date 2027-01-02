import { priceText } from './money.js';
import {
  cellOf,
  combinationsOf,
  optionBody,
  optionFields,
  optionProblems,
  variantsTarget,
} from './product-options.js';

export const PRODUCTS_PATH = '/store/products';
export const NEW_PRODUCT_PATH = `${PRODUCTS_PATH}/new`;
export const PRODUCTS_API = '/vendor/store/products';
export const productPath = (id) => `${PRODUCTS_PATH}/${id}`;
export const productApi = (id) => `${PRODUCTS_API}/${id}`;

export const LOST = ['NETWORK', 'TIMEOUT'];

// The server has its own copy of these numbers, and both must change together.
export const LIMITS = { name: 150, description: 5000, brand: 80, photos: 8 };
const TEXT_NAMES = {
  name: 'The product name',
  description: 'The description',
  brand: 'The brand',
};

export const CONDITION_OPTIONS = [
  { value: 'new', label: 'New' },
  { value: 'used', label: 'Used' },
  { value: 'refurbished', label: 'Refurbished' },
];

const STATUS_TEXT = { draft: 'Draft', published: 'Published', archived: 'Archived' };
export const STATUS_OPTIONS = [
  { value: 'draft', label: 'Drafts' },
  { value: 'published', label: 'Published' },
  { value: 'archived', label: 'Archived' },
];
export const statusText = ({ status }) => STATUS_TEXT[status] ?? status;

// The ids of the boxes, in the order of the page.
const DETAIL_FIELDS = [
  'name',
  'categorySlug',
  'condition',
  'brand',
  'description',
  'photoIds',
  'photosConfirmed',
];
export const productFields = (values) => [...DETAIL_FIELDS, ...optionFields(values)];

// The form for a product, or an empty one. See product-options.js for "options" and "cells".
export function productValues(product) {
  const options = (product?.options ?? []).map(({ name, values }, index) => ({
    key: String(index),
    name,
    values,
    typed: '',
  }));
  const sent = new Map(product?.variants.map((variant) => [JSON.stringify(variant.choices), variant]));
  const cells = {};
  for (const { key, choices } of combinationsOf(options)) {
    const variant = sent.get(JSON.stringify(choices));
    if (!variant) continue;
    const { price, sku, active } = variant;
    cells[key] = { price: priceText(price), sku, active };
  }
  return {
    name: product?.name ?? '',
    categorySlug: product?.categorySlug ?? '',
    condition: product?.condition ?? '',
    brand: product?.brand ?? '',
    description: product?.description ?? '',
    photoIds: product?.photos.map(({ id }) => id) ?? [],
    photosConfirmed: Boolean(product?.photosConfirmedAt),
    options,
    cells,
  };
}

// What a person sees in the form, to compare. Prices that are remembered for combinations that
// are not there now do not count as a change.
export const visible = (values) =>
  JSON.stringify({
    ...values,
    options: values.options.map(({ key, ...option }) => option),
    cells: combinationsOf(values.options).map(({ key }) => cellOf(values, key)),
  });

// Only what would stop a draft from being saved. What publishing needs is the server's answer.
export function productProblems(values) {
  const problems = {};
  if (!values.name.trim()) problems.name = 'Enter the product name';
  for (const [field, name] of Object.entries(TEXT_NAMES)) {
    const { length } = values[field].trim();
    if (length > LIMITS[field]) {
      problems[field] =
        `${name} must be ${LIMITS[field].toLocaleString('en')} characters or fewer. ` +
        `It has ${length.toLocaleString('en')}`;
    }
  }
  return { ...problems, ...optionProblems(values) };
}

export function productBody(values) {
  const { options, cells, ...details } = values;
  return {
    ...details,
    // Without photos there is nothing to confirm.
    photosConfirmed: details.photosConfirmed && details.photoIds.length > 0,
    ...optionBody(values),
  };
}

// The server names a price "variants.0.price", and all of them together "variants".
export function toFormFields(fields, values) {
  const renamed = {};
  for (const [key, message] of Object.entries(fields ?? {})) {
    const [first, index, last] = key.split('.');
    if (first === 'variants' && ['price', 'sku', 'active'].includes(last)) {
      renamed[`${last}-${index}`] = message;
    } else if (first === 'variants') renamed[variantsTarget(values)] = message;
    else renamed[first] = message;
  }
  return renamed;
}

// Other photos need a new confirmation. Another order of the same ones does not.
export const withPhotos = (values, photoIds) => {
  const same =
    photoIds.length === values.photoIds.length &&
    photoIds.every((id) => values.photoIds.includes(id));
  return { ...values, photoIds, photosConfirmed: same && values.photosConfirmed };
};

export function movePhoto(photoIds, id, position) {
  const rest = photoIds.filter((item) => item !== id);
  return [...rest.slice(0, position), id, ...rest.slice(position)];
}
