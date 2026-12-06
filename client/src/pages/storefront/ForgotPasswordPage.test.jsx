import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { renderApp } from '../../test/render-app.jsx';
import { checkAccessibility } from '../../test/axe.js';
import { okReply, errorReply } from '../../test/fake-api.js';

const emailField = () => screen.findByLabelText('Email address');
const submit = (user) => user.click(screen.getByRole('button', { name: 'Send reset code' }));

describe('ForgotPasswordPage', () => {
  it('shows a labelled email field, its own title and a way back to login', async () => {
    renderApp({ entry: '/forgot-password' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Forgot your password?' })
    ).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Forgot password | OnVendorsite'));
    expect(screen.getByLabelText('Email address')).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByRole('link', { name: 'Back to log in' })).toHaveAttribute('href', '/login');
  });

  it('is reachable from the login page', async () => {
    const { user } = renderApp({ entry: '/login' });
    await user.click(await screen.findByRole('link', { name: 'Forgot your password?' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Forgot your password?' })
    ).toBeInTheDocument();
  });

  it('asks for an email before asking the server', async () => {
    const { user, api } = renderApp({ entry: '/forgot-password' });
    await emailField();
    await submit(user);

    const summary = screen.getByRole('alert');
    await waitFor(() => expect(summary).toHaveFocus());
    expect(within(summary).getByRole('link', { name: 'Enter your email address' })).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('rejects an email in the wrong format', async () => {
    const { user, api } = renderApp({ entry: '/forgot-password' });
    await user.type(await emailField(), 'not-an-email');
    await submit(user);

    expect(screen.getByRole('link', { name: /right format/ })).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('sends the email and moves to the reset page with it filled in', async () => {
    const post = vi.fn(async () => okReply({ message: 'sent' }, 202));
    const { user } = renderApp({ entry: '/forgot-password', post });
    await user.type(await emailField(), 'ada@example.com');
    await submit(user);

    expect(post).toHaveBeenCalledWith(
      '/auth/forgot-password',
      { email: 'ada@example.com' },
      { authenticated: false }
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Reset your password' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveValue('ada@example.com');
    expect(
      screen.getByText('If this email belongs to an account, we have sent a password reset code to it.')
    ).toBeInTheDocument();
  });

  it('shows a general error when the server cannot be reached', async () => {
    const post = vi.fn(async () =>
      errorReply(0, { code: 'NETWORK', message: 'We could not reach the server. Check your connection and try again.' })
    );
    const { user } = renderApp({ entry: '/forgot-password', post });
    await user.type(await emailField(), 'ada@example.com');
    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not reach the server');
  });

  it('says how long to wait when the server asks for a pause', async () => {
    const post = vi.fn(async () =>
      errorReply(429, { code: 'RATE_LIMITED', message: 'Too many requests.', retryAfterSeconds: 45 })
    );
    const { user } = renderApp({ entry: '/forgot-password', post });
    await user.type(await emailField(), 'ada@example.com');
    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Please try again in 45 seconds.');
  });

  it('sends the form only once while it is waiting for the server', async () => {
    let finish;
    const post = vi.fn(() => new Promise((resolve) => (finish = resolve)));
    const { user } = renderApp({ entry: '/forgot-password', post });
    await user.type(await emailField(), 'ada@example.com');
    await submit(user);

    expect(screen.getByText('Sending…')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send reset code' }));
    expect(post).toHaveBeenCalledTimes(1);

    finish(okReply({ message: 'sent' }, 202));
    expect(await screen.findByRole('heading', { level: 1, name: 'Reset your password' })).toBeInTheDocument();
  });

  it('has no automatic accessibility violations, empty and with an error', async () => {
    const { user, container } = renderApp({ entry: '/forgot-password' });
    await emailField();
    expect(await checkAccessibility(container)).toEqual([]);

    await submit(user);
    expect(await checkAccessibility(container)).toEqual([]);
  });
});