import { loadProducts } from './load-products.js';
import { LOST, PRODUCTS_API, productApi, productBody, productValues } from './product-form.js';

const problem = (code, message) => ({ error: { code, message } });
const NOT_SAVED = problem(
  'LOST',
  'The connection was lost and your changes were not saved. Please try again.'
);
const tidy = (text) => text.replace(/\s+/g, ' ').trim();

// The server tidies the spaces in a text, so they do not count.
const sameContent = (a, b) => {
  const plain = (body) =>
    JSON.stringify(body, (key, value) => (typeof value === 'string' ? tidy(value) : value));
  return plain(a) === plain(b);
};

// Adding twice would make two products, so after a lost connection the real list is read first.
async function findAdded(api, { body, listing }) {
  const latest = await loadProducts(api);
  if (!latest.ok || latest.data.refused) {
    return problem(
      'UNSURE',
      'The connection was lost, so we do not know if the product was added. ' +
        'Look at your list of products before you try again.'
    );
  }
  const known = new Set(listing.products.map(({ id }) => id));
  const added = latest.data.products.find(
    ({ id, name, status }) => !known.has(id) && status === 'draft' && name === tidy(body.name)
  );
  const more = latest.data.total > listing.total;
  return added && more ? { product: added } : NOT_SAVED;
}

// The change may have been saved without our hearing of it. Sending it again would then be
// refused as out of date, so the real product is read first.
async function findChanged(api, { body, product, error }) {
  const latest = await api.get(productApi(product.id));
  if (!latest.ok) return { error };
  const current = latest.data.product;
  if (current.version === product.version) return NOT_SAVED;
  return sameContent(productBody(productValues(current)), body)
    ? { product: current }
    : { error: { code: 'PRODUCT_CHANGED' } };
}

// Saves a new or a changed product. Returns { product } or { error }. A new product has at least
// its id. "listing" is the list from before a new product was added.
export async function saveProduct(api, { product, listing, values }) {
  const body = productBody(values);
  const result = product
    ? await api.post(productApi(product.id), { ...body, version: product.version })
    : await api.post(PRODUCTS_API, body);
  if (result.ok) return { product: result.data.product };
  const { error } = result;
  if (!LOST.includes(error?.code)) return { error };
  return product ? findChanged(api, { body, product, error }) : findAdded(api, { body, listing });
}
