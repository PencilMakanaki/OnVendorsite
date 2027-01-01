import { toPicture } from '../media/media.presenter.js';

// What a vendor sees of their own store.
export function toVendorStore(store, { category, logo, banner }) {
  return {
    id: String(store._id),
    name: store.name,
    slug: store.slug,
    categorySlug: store.categorySlug,
    categoryName: category?.name ?? null,
    shortDescription: store.shortDescription ?? '',
    about: store.about ?? '',
    logo: logo ? toPicture(logo) : null,
    banner: banner ? { ...toPicture(banner), position: store.bannerPosition } : null,
    status: store.status,
    createdAt: store.createdAt,
  };
}
