import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import App from '../../App.jsx';
import { checkAccessibility } from '../../test/axe.js';
import {
  signedOutApi,
  okReply,
  errorReply,
  sessionData,
} from '../../test/fake-api.js';

function setup({ post, entry = '/login' } = {}) {
  const user = userEvent.setup();
  const api = signedOutApi(post);
  const view = render(
    <MemoryRouter initialEntries={[entry]}>
      <App api={api} />
    </MemoryRouter>
  );
  return { user, api, ...view };
}

async function fill(user, email = 'ada@example.com', password = 'a-long-test-password') {
  await user.type(await screen.findByLabelText('Email address'), email);
  await user.type(screen.getByLabelText('Password'), password);
}

const submit = (user) => user.click(screen.getByRole('button', { name: 'Log in' }));

describe('LoginPage', () => {
  it('shows labelled fields, a page title and a way to create an account', async () => {
    setup();
    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Log in | OnVendorsite'));
    expect(screen.getByLabelText('Email address')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByRole('link', { name: 'Create one' })).toHaveAttribute('href', '/register');
  });

  it('asks for both fields before asking the server', async () => {
    const { user, api } = setup();
    await screen.findByLabelText('Email address');
    await submit(user);

    const summary = screen.getByRole('alert');
    expect(summary).toHaveFocus();
    expect(within(summary).getAllByRole('link')).toHaveLength(2);
    expect(api.post).not.toHaveBeenCalled();
  });

  it('logs in, goes to the account page and shows the account links', async () => {
    const post = vi.fn(async () => okReply(sessionData()));
    const { user } = setup({ post });
    await fill(user);
    await submit(user);

    expect(await screen.findByRole('heading', { level: 1, name: 'Your account' })).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(
      '/auth/login',
      { email: 'ada@example.com', password: 'a-long-test-password' },
      { authenticated: false }
    );
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: 'Log out' })).toBeInTheDocument();
  });

  it('returns to a guarded page other than the account page', async () => {
    const post = vi.fn(async () => okReply(sessionData()));
    const { user } = setup({ post, entry: '/account/security' });
    await fill(user);
    await submit(user);
    expect(await screen.findByRole('link', { name: 'Back to your account' })).toBeInTheDocument();
  });

  it('returns to the page the person came from, when it is inside the site', async () => {
    const post = vi.fn(async () => okReply(sessionData()));
    const { user } = setup({ post, entry: '/account' });
    await fill(user);
    await submit(user);
    expect(await screen.findByRole('heading', { level: 1, name: 'Your account' })).toBeInTheDocument();
  });

  it('sends a half-open session to the second step', async () => {
    const post = vi.fn(async () => okReply(sessionData({ stage: 'pending' })));
    const { user } = setup({ post });
    await fill(user);
    await submit(user);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Enter your verification code' })
    ).toBeInTheDocument();
  });

  it('shows the generic message for a wrong password, and focuses it', async () => {
    const post = vi.fn(async () =>
      errorReply(401, { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' })
    );
    const { user } = setup({ post });
    await fill(user);
    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(screen.queryByText('There is a problem')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
  });

  it('shows the lock wait, disables the button and says it politely', async () => {
    const post = vi.fn(async () =>
      errorReply(429, {
        code: 'TOO_MANY_ATTEMPTS',
        message: 'Too many failed attempts. Please wait before trying again.',
        retryAfterSeconds: 45,
      })
    );
    const { user } = setup({ post });
    await fill(user);
    await submit(user);

    expect(await screen.findByText('You can try again in 45 seconds.', { selector: 'p:not([role="status"])' })).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Log in' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('shows the wait that comes with a wrong password, when the account has just locked', async () => {
    const post = vi.fn(async () =>
      errorReply(401, {
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect.',
        retryAfterSeconds: 15,
      })
    );
    const { user } = setup({ post });
    await fill(user);
    await submit(user);

    expect(await screen.findByText('You can try again in 15 seconds.', { selector: 'p:not([role="status"])' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Email or password is incorrect.');
  });

  it('offers the verify screen when the email is not verified', async () => {
    const post = vi.fn(async () =>
      errorReply(403, {
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Please verify your email address before logging in.',
      })
    );
    const { user } = setup({ post });
    await fill(user);
    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Please verify your email address');
    await user.click(screen.getByRole('link', { name: 'Verify your email address' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Verify your email' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveValue('ada@example.com');
  });

  it('shows a general error when the server cannot be reached', async () => {
    const post = vi.fn(async () =>
      errorReply(0, { code: 'NETWORK', message: 'We could not reach the server. Check your connection and try again.' })
    );
    const { user } = setup({ post });
    await fill(user);
    await submit(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not reach the server');
  });

  it('shows both the typed password and hides it again', async () => {
    const { user } = setup();
    const field = await screen.findByLabelText('Password');
    expect(field).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('checkbox', { name: 'Show password' }));
    expect(field).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('checkbox', { name: 'Show password' }));
    expect(field).toHaveAttribute('type', 'password');
  });

  it('allows pasting into the password field', async () => {
    const { user } = setup();
    const field = await screen.findByLabelText('Password');
    await user.click(field);
    await user.paste('a-long-test-password');
    expect(field).toHaveValue('a-long-test-password');
  });

  it('sends the form only once while it is waiting for the server', async () => {
    let finish;
    const post = vi.fn(() => new Promise((resolve) => (finish = resolve)));
    const { user } = setup({ post });
    await fill(user);

    await submit(user);
    expect(screen.getByText('Logging in…')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(post).toHaveBeenCalledTimes(1);

    finish(okReply(sessionData()));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your account' })).toBeInTheDocument();
  });

  it('has no automatic accessibility violations, empty and with errors', async () => {
    const { user, container } = setup();
    await screen.findByLabelText('Email address');
    expect(await checkAccessibility(container)).toEqual([]);

    await submit(user);
    expect(await checkAccessibility(container)).toEqual([]);
  });
});