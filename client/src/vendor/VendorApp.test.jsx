import { describe, it, expect, vi } from 'vitest';
import { fireEvent, screen, within, waitFor } from '@testing-library/react';
import { checkAccessibility } from '../test/axe.js';
import { okReply } from '../test/fake-api.js';
import { renderVendor, vendorSession } from '../test/render-vendor.jsx';

const HOME_HEADING = { level: 1, name: 'OnVendorsite for vendors' };
const mainNav = () => within(screen.getByRole('navigation', { name: 'Main' }));

async function logIn(user) {
  await user.type(await screen.findByLabelText('Email address'), 'ada@example.com');
  await user.type(screen.getByLabelText('Password'), 'a-long-test-password');
  await user.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('the vendor portal', () => {
  it('has the landmarks, its own name and links for a signed-out visitor', async () => {
    renderVendor();
    expect(await mainNav().findByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(mainNav().getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: 'OnVendorsite Vendors' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByRole('heading', HOME_HEADING)).toBeInTheDocument();
    expect(document.title).toBe('Vendor home | OnVendorsite');
  });

  it('registers a vendor against the vendor address, not the customer one', async () => {
    const post = vi.fn(async () => okReply({ message: 'Registration received.' }, 202));
    const { user } = renderVendor({ entry: '/register', post });
    await screen.findByRole('heading', { level: 1, name: 'Create your vendor account' });
    await waitFor(() => expect(document.title).toBe('Create vendor account | OnVendorsite'));

    // Typing itself is covered by the RegisterPage tests.
    const values = {
      'First name': 'Ada',
      'Last name': 'Obi',
      'Email address': 'ada@example.com',
      'Phone number': '08031234567',
      Password: 'a-long-test-password',
      'Confirm password': 'a-long-test-password',
    };
    for (const [label, value] of Object.entries(values)) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    await user.click(screen.getByRole('checkbox', { name: /Terms and Conditions/ }));
    await user.click(screen.getByRole('checkbox', { name: /Privacy Policy/ }));
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { level: 1, name: /verify your email/i })).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0]).toBe('/vendor/register');
  });

  it('lands on the vendor home page after logging in', async () => {
    const { user } = renderVendor({ entry: '/login', post: async () => okReply(vendorSession()) });
    await logIn(user);
    expect(await screen.findByRole('heading', HOME_HEADING)).toBeInTheDocument();
    expect(await screen.findByText(/You have not started an application/)).toBeInTheDocument();
  });

  it('lands on the vendor home page after the second step', async () => {
    const post = async (path) =>
      okReply(vendorSession({ stage: path === '/auth/login' ? 'pending' : 'complete' }));
    const { user } = renderVendor({ entry: '/login', post });
    await logIn(user);
    await user.type(await screen.findByLabelText('Verification code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('heading', HOME_HEADING)).toBeInTheDocument();
  });

  it('returns to the guarded page the vendor came from, not to the home page', async () => {
    const { user } = renderVendor({
      entry: '/account/security',
      post: async () => okReply(vendorSession()),
    });
    await logIn(user);
    expect(await screen.findByRole('link', { name: 'Back to your account' })).toBeInTheDocument();
  });

  it('sends a signed-in vendor from the login page to the vendor home page', async () => {
    renderVendor({ entry: '/login', session: vendorSession() });
    expect(await screen.findByRole('heading', HOME_HEADING)).toBeInTheDocument();
  });

  it('logs out to the signed-out home page', async () => {
    const { user, api } = renderVendor({ entry: '/account', session: vendorSession() });
    await screen.findByRole('heading', { level: 1, name: 'Your account' });
    await user.click(mainNav().getByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('link', { name: 'create a vendor account' })).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/auth/logout', undefined, { authenticated: false });
  });

  it('shows the not found page, with a way home, for unknown addresses', async () => {
    renderVendor({ entry: '/nowhere' });
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
  });

  it('has no automatic accessibility violations on the register page', async () => {
    const { container } = renderVendor({ entry: '/register' });
    await screen.findByRole('heading', { level: 1, name: 'Create your vendor account' });
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
