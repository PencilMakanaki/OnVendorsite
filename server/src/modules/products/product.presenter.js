import { toPicture } from '../media/media.presenter.js';

export const toVendorVariant = (variant) => ({
  id: String(variant._id),
  choices: variant.choices.map(({ value }) => value),
  price: variant.price,
  sku: variant.sku,
  active: variant.active,
});

// "photos" are the library records, in any order. "problems" is what publishing still needs.
export function toVendorProduct(product, { variants, photos, problems }) {
  const byId = new Map(photos.map((asset) => [String(asset._id), asset]));
  return {
    id: String(product._id),
    version: product.version,
    status: product.status,
    slug: product.slug ?? null,
    canDelete: product.status === 'draft',
    name: product.name,
    description: product.description,
    categorySlug: product.categorySlug,
    condition: product.condition,
    brand: product.brand,
    photos: product.photos
      .map((id) => byId.get(String(id)))
      .filter(Boolean)
      .map(toPicture),
    photosConfirmedAt: product.photosConfirmedAt ?? null,
    options: product.options.map(({ name, values }) => ({ name, values: [...values] })),
    variants: variants.map(toVendorVariant),
    problems,
    updatedAt: product.updatedAt,
  };
}

// One line of the vendor's list. "prices" is { from, to, combinations } or undefined.
export const toProductSummary = (product, { photo, prices }) => ({
  id: String(product._id),
  name: product.name,
  status: product.status,
  photo: photo ? toPicture(photo) : null,
  priceFrom: prices?.from ?? null,
  priceTo: prices?.to ?? null,
  combinations: prices?.combinations ?? 0,
  updatedAt: product.updatedAt,
});
