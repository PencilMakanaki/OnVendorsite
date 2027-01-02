import { priceText, readPrice } from './money.js';

export const PRODUCTS_PATH = '/store/products';
export const NEW_PRODUCT_PATH = `${PRODUCTS_PATH}/new`;
export const PRODUCTS_API = '/vendor/store/products';
export const productPath = (id) => `${PRODUCTS_PATH}/${id}`;
export const productApi = (id) => `${PRODUCTS_API}/${id}`;

export const LOST = ['NETWORK', 'TIMEOUT'];

// The server has its own copy of these numbers, and both must change together.
export const LIMITS = { name: 150, description: 5000, brand: 80, photos: 8, sku: 40 };
const TEXT_NAMES = {
  name: 'The product name',
  description: 'The description',
  brand: 'The brand',
  sku: 'The stock code',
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
export const PRODUCT_FIELDS = [
  'name',
  'categorySlug',
  'condition',
  'brand',
  'description',
  'photoIds',
  'photosConfirmed',
  'price',
  'sku',
];

// The form for a product with one price, or an empty one.
export function productValues(product) {
  const [variant] = product?.variants ?? [];
  return {
    name: product?.name ?? '',
    categorySlug: product?.categorySlug ?? '',
    condition: product?.condition ?? '',
    brand: product?.brand ?? '',
    description: product?.description ?? '',
    photoIds: product?.photos.map(({ id }) => id) ?? [],
    photosConfirmed: Boolean(product?.photosConfirmedAt),
    price: priceText(variant?.price ?? null),
    sku: variant?.sku ?? '',
  };
}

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
  const { problem } = readPrice(values.price);
  if (problem) problems.price = problem;
  return problems;
}

export function productBody(values) {
  const { price, sku, ...details } = values;
  return {
    ...details,
    // Without photos there is nothing to confirm.
    photosConfirmed: details.photosConfirmed && details.photoIds.length > 0,
    options: [],
    variants: [{ choices: [], price: readPrice(price).kobo, sku, active: true }],
  };
}

// The server names a price "variants" or "variants.0.price". Here it is the one price box.
export function toFormFields(fields = {}) {
  const renamed = {};
  for (const [key, message] of Object.entries(fields)) {
    const [first, , last] = key.split('.');
    if (first === 'variants') renamed[last === 'sku' ? 'sku' : 'price'] = message;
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
