// What a vendor sees of their own store.
export function toVendorStore(store) {
  return {
    id: String(store._id),
    name: store.name,
    slug: store.slug,
    categorySlug: store.categorySlug,
    status: store.status,
    createdAt: store.createdAt,
  };
}
