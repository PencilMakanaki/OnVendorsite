import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import VendorApp from '../vendor/VendorApp.jsx';
import { branchListing, documentListing, mediaListing, productListing } from './application-data.js';
import { createFakeApi, customerUser, errorReply, okReply, sessionData } from './fake-api.js';

export const vendorUser = { ...customerUser, role: 'vendor' };
export const vendorSession = (options) => ({
  ...sessionData({ user: vendorUser, ...options }),
  portal: 'vendor',
});

export const testCategories = [
  { slug: 'fashion', name: 'Fashion' },
  { slug: 'electronics', name: 'Electronics' },
];

const signedOut = errorReply(401, { code: 'UNAUTHENTICATED', message: 'Please log in.' });

// "session" is null for a signed-out visitor. "application" answers GET /vendor/application
// "categories" answers GET /public/categories, "documents" GET /vendor/application/documents,
// "products" gets the rest of the address after /vendor/store/products,
// "store" GET /vendor/store, "branches" and "media" the
// addresses under it, and "checks" and "history" the addresses with those names.
export function renderVendor({
  entry = '/',
  session = null,
  application = async () => okReply({ application: null }),
  categories = async () => okReply({ categories: testCategories }),
  checks = async () => okReply({ ready: true, problems: [] }),
  history = async () => okReply({ history: [] }),
  documents = async () => okReply(documentListing()),
  store = async () => okReply({ store: null }),
  branches = async () => okReply(branchListing()),
  media = async () => okReply(mediaListing()),
  products = async () => okReply(productListing()),
  post,
  upload,
} = {}) {
  const user = userEvent.setup();
  const api = createFakeApi({ post });
  api.upload = vi.fn(upload);
  api.get = vi.fn(async (path) => {
    if (path === '/auth/session') return session ? okReply(session) : signedOut;
    if (path === '/vendor/application') return application();
    if (path === '/public/categories') return categories();
    if (path === '/vendor/application/documents') return documents();
    if (path === '/vendor/application/checks') return checks();
    if (path === '/vendor/application/history') return history();
    if (path === '/vendor/store') return store();
    if (path === '/vendor/store/branches') return branches();
    if (path === '/vendor/store/media') return media();
    if (path.startsWith('/vendor/store/products')) {
      return products(path.slice('/vendor/store/products'.length));
    }
    throw new Error(`Unexpected GET ${path}`);
  });
  const view = render(
    <MemoryRouter initialEntries={[entry]}>
      <VendorApp api={api} />
    </MemoryRouter>
  );
  return { user, api, ...view };
}
