import { loadMedia } from '../media/media.js';
import { PRODUCTS_API, productApi } from './product-form.js';

// "refused" is why the page cannot be used at all. Trying again would not help.
const REFUSED = ['NO_STORE', 'PRODUCT_NOT_FOUND'];
const orRefused = (result) =>
  REFUSED.includes(result.error?.code)
    ? { ok: true, data: { refused: result.error.message } }
    : result;

export async function loadProducts(api, { search = '', status = '', page = 1 } = {}) {
  const query = new URLSearchParams();
  if (search) query.set('search', search);
  if (status) query.set('status', status);
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return orRefused(await api.get(text ? `${PRODUCTS_API}?${text}` : PRODUCTS_API));
}

// Everything the form needs, or nothing. Without an id it is for a new product, and "listing" is
// the list as it is now.
export async function loadProductForm(api, productId) {
  const [main, categories, media] = await Promise.all([
    productId ? api.get(productApi(productId)).then(orRefused) : loadProducts(api),
    api.get('/public/categories', { authenticated: false }),
    loadMedia(api),
  ]);
  if (!main.ok || main.data.refused) return main;
  if (!categories.ok) return categories;
  if (!media.ok) return media;
  return {
    ok: true,
    data: {
      product: productId ? main.data.product : null,
      listing: productId ? null : main.data,
      canEdit: main.data.canEdit,
      categories: categories.data.categories,
      media: media.data.media,
    },
  };
}
