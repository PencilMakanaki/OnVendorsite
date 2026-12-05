import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import App from '../App.jsx';
import { idleApi, signedOutApi, signedInApi } from '../test/fake-api.js';

function renderApp(api) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <App api={api} />
    </MemoryRouter>
  );
}

describe('the header', () => {
  it('shows only Home while the first session check is still running', () => {
    renderApp(idleApi());
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav).toHaveTextContent('Home');
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Account' })).not.toBeInTheDocument();
  });

  it('offers Log in and Create account to a signed-out visitor', async () => {
    renderApp(signedOutApi());
    expect(await screen.findByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register');
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument();
  });

  it('offers Account and Log out to a signed-in person', async () => {
    renderApp(signedInApi());
    expect(await screen.findByRole('link', { name: 'Account' })).toHaveAttribute('href', '/account');
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
  });

  it('logs out through the API, goes home and shows the signed-out links', async () => {
    const user = userEvent.setup();
    const api = signedInApi();
    renderApp(api);

    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/auth/logout', undefined, { authenticated: false });
    expect(api.clearSession).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Welcome to OnVendorsite' })).toHaveFocus());
  });
});