import { call } from '../vendors/application-test-helpers.js';
import { uploaded } from '../media/media-test-helpers.js';

export const variantBody = (overrides = {}) => ({
  choices: [],
  price: 1_500_000,
  sku: '',
  active: true,
  ...overrides,
});

// A complete product without options, apart from its photos.
export const productBody = (overrides = {}) => ({
  name: 'Red running shoe',
  description: 'Light shoes for running.',
  categorySlug: 'fashion',
  condition: 'new',
  brand: '',
  photoIds: [],
  photosConfirmed: false,
  options: [],
  variants: [variantBody()],
  ...overrides,
});

export const SIZE_AND_COLOUR = [
  { name: 'Size', values: ['40', '41'] },
  { name: 'Colour', values: ['Red', 'Blue'] },
];
export const fourVariants = (overrides = {}) =>
  [
    ['40', 'Red'],
    ['40', 'Blue'],
    ['41', 'Red'],
    ['41', 'Blue'],
  ].map((choices) => variantBody({ choices, ...overrides }));

// "path" starts after /vendor/store/products.
export const products = (tokens, path, body, options) =>
  call(tokens, 'post', `/vendor/store/products${path}`, body, options);
export const productAt = (tokens, path = '') => call(tokens, 'get', `/vendor/store/products${path}`);

export async function created(tokens, overrides) {
  const res = await products(tokens, '', productBody(overrides));
  if (res.status !== 201) throw new Error(`Could not create: ${JSON.stringify(res.body)}`);
  return res.body.data.product;
}

export async function published(tokens, overrides) {
  const photo = await uploaded(tokens);
  const draft = await created(tokens, { photoIds: [photo.id], photosConfirmed: true, ...overrides });
  const res = await products(tokens, `/${draft.id}/publish`, {});
  if (res.status !== 200) throw new Error(`Could not publish: ${JSON.stringify(res.body)}`);
  return res.body.data.product;
}

// What the form sends for a product as it is now.
export const formOf = (product, overrides = {}) => ({
  version: product.version,
  name: product.name,
  description: product.description,
  categorySlug: product.categorySlug,
  condition: product.condition,
  brand: product.brand,
  photoIds: product.photos.map(({ id }) => id),
  photosConfirmed: product.photosConfirmedAt !== null,
  options: product.options,
  variants: product.variants.map(({ id, ...variant }) => variant),
  ...overrides,
});
