import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { renderApp } from '../../test/render-app.jsx';
import { signedInApi } from '../../test/fake-api.js';

describe('HomePage', () => {
  it('is honest that nothing can be bought yet', async () => {
    renderApp({ entry: '/' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome to OnVendorsite' })).toBeInTheDocument();
    expect(screen.getByText(/there is nothing to shop for yet/)).toBeInTheDocument();
  });

  it('links a signed-out visitor to About Us and to creating an account', async () => {
    renderApp({ entry: '/' });
    expect(await screen.findByRole('link', { name: 'create an account' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: 'Learn more about OnVendorsite' })).toHaveAttribute('href', '/about');
  });

  it('links a signed-in person to About Us only', async () => {
    renderApp({ entry: '/', api: signedInApi() });
    await screen.findByRole('button', { name: 'Log out' });
    expect(screen.getByRole('link', { name: 'Learn more about OnVendorsite' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'create an account' })).not.toBeInTheDocument();
  });
});