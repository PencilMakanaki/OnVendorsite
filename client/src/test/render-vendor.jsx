import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import VendorApp from '../vendor/VendorApp.jsx';
import { createFakeApi, customerUser, errorReply, okReply, sessionData } from './fake-api.js';

export const vendorUser = { ...customerUser, role: 'vendor' };
export const vendorSession = (options) => ({
  ...sessionData({ user: vendorUser, ...options }),
  portal: 'vendor',
});

const signedOut = errorReply(401, { code: 'UNAUTHENTICATED', message: 'Please log in.' });

// "session" is null for a signed-out visitor. "application" answers GET /vendor/application.
export function renderVendor({
  entry = '/',
  session = null,
  application = async () => okReply({ application: null }),
  post,
} = {}) {
  const user = userEvent.setup();
  const api = createFakeApi({ post });
  api.get = vi.fn(async (path) => {
    if (path === '/auth/session') return session ? okReply(session) : signedOut;
    if (path === '/vendor/application') return application();
    throw new Error(`Unexpected GET ${path}`);
  });
  const view = render(
    <MemoryRouter initialEntries={[entry]}>
      <VendorApp api={api} />
    </MemoryRouter>
  );
  return { user, api, ...view };
}
