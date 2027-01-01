// What a vendor sees of their own store.
export function toVendorStore(store, category) {
  return {
    id: String(store._id),
    name: store.name,
    slug: store.slug,
    categorySlug: store.categorySlug,
    categoryName: category?.name ?? null,
    shortDescription: store.shortDescription ?? '',
    about: store.about ?? '',
    status: store.status,
    createdAt: store.createdAt,
  };
}
