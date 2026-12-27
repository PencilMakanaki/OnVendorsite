import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import App from '../../App.jsx';
import { checkAccessibility } from '../../test/axe.js';
import { signedInApi, signedOutApi, okReply, errorReply, customerUser } from '../../test/fake-api.js';

function setup({ api, entry = '/account' } = {}) {
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={[entry]}>
      <App api={api} />
    </MemoryRouter>
  );
  return { user, api, ...view };
}

describe('AccountPage', () => {
  it('shows the details the server gave, under the right headings', async () => {
    setup({ api: signedInApi() });
    expect(await screen.findByRole('heading', { level: 1, name: 'Your account' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Account | OnVendorsite'));
    expect(screen.getByText('Ada Obi')).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(screen.getByText('Off')).toBeInTheDocument();
  });

  it('shows two-step verification as on when it is', async () => {
    setup({ api: signedInApi(undefined, { user: { ...customerUser, mfaEnabled: true } }) });
    expect(await screen.findByText('On')).toBeInTheDocument();
  });

  it('sends a signed-out visitor to the login page', async () => {
    setup({ api: signedOutApi() });
    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
  });

  it('logs out from the page and returns home', async () => {
    const api = signedInApi();
    const { user } = setup({ api });
    const buttons = await screen.findAllByRole('button', { name: 'Log out' });
    await user.click(buttons[buttons.length - 1]);

    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome to OnVendorsite' })).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/auth/logout', undefined, { authenticated: false });
    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument();
  });

  it('logs out of all devices, then returns home', async () => {
    const post = vi.fn(async (path) =>
      path === '/auth/logout-all' ? okReply({ message: 'Logged out of all sessions.' }) : okReply()
    );
    const api = signedInApi(post);
    const { user } = setup({ api });
    await user.click(await screen.findByRole('button', { name: 'Log out of all devices' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome to OnVendorsite' })).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/auth/logout-all', {});
    expect(api.clearSession).toHaveBeenCalled();
  });

  it('shows an error and stays signed in when logging out of all devices fails', async () => {
    const post = vi.fn(async () =>
      errorReply(0, { code: 'NETWORK', message: 'We could not reach the server. Check your connection and try again.' })
    );
    const { user } = setup({ api: signedInApi(post) });
    await user.click(await screen.findByRole('button', { name: 'Log out of all devices' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not reach the server');
    expect(screen.getByRole('heading', { level: 1, name: 'Your account' })).toBeInTheDocument();
  });

  it('keeps a signed-in person away from the login and register pages', async () => {
    const { unmount } = setup({ api: signedInApi(), entry: '/login' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Your account' })).toBeInTheDocument();
    unmount();

    setup({ api: signedInApi(), entry: '/register' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Your account' })).toBeInTheDocument();
  });

  it('shows no phone number or other fields the server did not give', async () => {
    setup({ api: signedInApi() });
    await screen.findByRole('heading', { level: 1, name: 'Your account' });
    expect(screen.queryByText(/phone/i)).not.toBeInTheDocument();
  });

  it('has no automatic accessibility violations', async () => {
    const { container } = setup({ api: signedInApi() });
    await screen.findByRole('heading', { level: 1, name: 'Your account' });
    expect(await checkAccessibility(container)).toEqual([]);
  });
});