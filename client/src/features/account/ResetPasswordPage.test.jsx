import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { renderApp } from '../../test/render-app.jsx';
import { checkAccessibility } from '../../test/axe.js';
import { okReply, errorReply } from '../../test/fake-api.js';

const FROM_FORGOT = {
  pathname: '/reset-password',
  state: { email: 'ada@example.com', justRequested: true },
};
const NEW_PASSWORD = 'a-brand-new-password-42';

async function fillAll(user) {
  await user.type(await screen.findByLabelText('Reset code'), '1234 5678');
  await user.type(screen.getByLabelText('New password'), NEW_PASSWORD);
  await user.type(screen.getByLabelText('Confirm new password'), NEW_PASSWORD);
}

const submit = (user) => user.click(screen.getByRole('button', { name: 'Change password' }));

describe('ResetPasswordPage', () => {
  it('fills in the email, explains what happened and has its own title', async () => {
    renderApp({ entry: FROM_FORGOT });
    expect(await screen.findByRole('heading', { level: 1, name: 'Reset your password' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Reset your password | OnVendorsite'));
    expect(screen.getByLabelText('Email address')).toHaveValue('ada@example.com');
    expect(
      screen.getByText('If this email belongs to an account, we have sent a password reset code to it.')
    ).toBeInTheDocument();
  });

  it('asks for the email when the person arrives without one', async () => {
    renderApp({ entry: '/reset-password' });
    expect(await screen.findByLabelText('Email address')).toHaveValue('');
    expect(screen.queryByText(/we have sent a password reset code/)).not.toBeInTheDocument();
  });

  it('takes a numeric one-time code and offers password manager fields', async () => {
    renderApp({ entry: FROM_FORGOT });
    const field = await screen.findByLabelText('Reset code');
    expect(field).toHaveAttribute('inputmode', 'numeric');
    expect(field).toHaveAttribute('autocomplete', 'one-time-code');
    expect(screen.getByLabelText('New password')).toHaveAttribute('autocomplete', 'new-password');
  });

  it('shows a summary of every problem and takes focus when the form is empty', async () => {
    const { user, api } = renderApp({ entry: '/reset-password' });
    await screen.findByLabelText('Reset code');
    await submit(user);

    const summary = screen.getByRole('alert');
    await waitFor(() => expect(summary).toHaveFocus());
    expect(within(summary).getAllByRole('link')).toHaveLength(4);
    expect(api.post).not.toHaveBeenCalled();
  });

  it('rejects a code that is not 8 digits before asking the server', async () => {
    const { user, api } = renderApp({ entry: FROM_FORGOT });
    await user.type(await screen.findByLabelText('Reset code'), '123456');
    await user.type(screen.getByLabelText('New password'), NEW_PASSWORD);
    await user.type(screen.getByLabelText('Confirm new password'), NEW_PASSWORD);
    await submit(user);

    expect(screen.getByRole('link', { name: 'Enter the 8-digit code from your email' })).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('notices a confirmation that does not match', async () => {
    const { user, api } = renderApp({ entry: FROM_FORGOT });
    await user.type(await screen.findByLabelText('Reset code'), '12345678');
    await user.type(screen.getByLabelText('New password'), NEW_PASSWORD);
    await user.type(screen.getByLabelText('Confirm new password'), 'something-different-1');
    await submit(user);

    expect(screen.getByRole('link', { name: 'The passwords do not match' })).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('changes the password, then shows the success page with focus on the heading', async () => {
    const post = vi.fn(async () => okReply({ message: 'done' }));
    const { user } = renderApp({ entry: FROM_FORGOT, post });
    await fillAll(user);
    await submit(user);

    expect(post).toHaveBeenCalledWith(
      '/auth/reset-password',
      {
        email: 'ada@example.com',
        code: '12345678',
        password: NEW_PASSWORD,
        passwordConfirmation: NEW_PASSWORD,
      },
      { authenticated: false }
    );
    const heading = await screen.findByRole('heading', { level: 1, name: 'Password changed' });
    await waitFor(() => expect(heading).toHaveFocus());
    await waitFor(() => expect(document.title).toBe('Password changed | OnVendorsite'));
    expect(screen.getByText(/logged out on all your devices/)).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('shows the server message on the code field when the code is wrong', async () => {
    const post = vi.fn(async () =>
      errorReply(400, {
        code: 'INVALID_OR_EXPIRED_CODE',
        message: 'The code is invalid or has expired. You can request a new code.',
      })
    );
    const { user } = renderApp({ entry: FROM_FORGOT, post });
    await fillAll(user);
    await submit(user);

    const summary = await screen.findByRole('alert');
    await waitFor(() => expect(summary).toHaveFocus());
    expect(screen.getByLabelText('Reset code')).toHaveAccessibleDescription(/invalid or has expired/);
    expect(screen.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeInTheDocument();
  });

  it('puts the server field errors on the fields and in the summary', async () => {
    const post = vi.fn(async () =>
      errorReply(400, {
        code: 'VALIDATION_FAILED',
        message: 'Some fields need attention.',
        fields: { password: 'Password must be at least 10 characters.' },
      })
    );
    const { user } = renderApp({ entry: FROM_FORGOT, post });
    await fillAll(user);
    await submit(user);

    const summary = await screen.findByRole('alert');
    expect(
      within(summary).getByRole('link', { name: 'Password must be at least 10 characters.' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toHaveAttribute('aria-invalid', 'true');
  });

  it('says how long to wait when the server asks for a pause', async () => {
    const post = vi.fn(async () =>
      errorReply(429, { code: 'RATE_LIMITED', message: 'Too many requests.', retryAfterSeconds: 45 })
    );
    const { user } = renderApp({ entry: FROM_FORGOT, post });
    await fillAll(user);
    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Please try again in 45 seconds.');
  });

  it('shows both new passwords when asked', async () => {
    const { user } = renderApp({ entry: FROM_FORGOT });
    await screen.findByLabelText('New password');
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Confirm new password')).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('checkbox', { name: 'Show passwords' }));
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('Confirm new password')).toHaveAttribute('type', 'text');
  });

  it('allows pasting into the new password field', async () => {
    const { user } = renderApp({ entry: FROM_FORGOT });
    const field = await screen.findByLabelText('New password');
    await user.click(field);
    await user.paste(NEW_PASSWORD);
    expect(field).toHaveValue(NEW_PASSWORD);
  });

  it('has no automatic accessibility violations, empty and with errors', async () => {
    const { user, container } = renderApp({ entry: '/reset-password' });
    await screen.findByLabelText('Reset code');
    expect(await checkAccessibility(container)).toEqual([]);

    await submit(user);
    expect(await checkAccessibility(container)).toEqual([]);
  });
});