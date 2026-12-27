import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { renderApp } from '../../test/render-app.jsx';
import { okReply, errorReply } from '../../test/fake-api.js';

const FROM_FORGOT = {
  pathname: '/reset-password',
  state: { email: 'ada@example.com', justRequested: true },
};

const resend = async (user) =>
  user.click(await screen.findByRole('button', { name: 'Send a new code' }));

describe('Send a new code on the reset page', () => {
  it('asks again, shows a neutral note, starts a wait and refuses a second click', async () => {
    const post = vi.fn(async () => okReply({ message: 'sent' }, 202));
    const { user } = renderApp({ entry: FROM_FORGOT, post });
    await resend(user);

    expect(post).toHaveBeenCalledWith(
      '/auth/forgot-password',
      { email: 'ada@example.com' },
      { authenticated: false }
    );
    expect(
      await screen.findByText('If this email belongs to an account, we have sent a new password reset code to it.')
    ).toBeInTheDocument();
    expect(screen.getByText('You can ask for another code in 60 seconds.')).toBeInTheDocument();

    const button = screen.getByRole('button', { name: 'Send a new code' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('needs an email before it can send a new code', async () => {
    const { user, api } = renderApp({ entry: '/reset-password' });
    await resend(user);

    const summary = screen.getByRole('alert');
    await waitFor(() => expect(summary).toHaveFocus());
    expect(within(summary).getByRole('link', { name: 'Enter your email address' })).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('uses the wait the server asks for when it refuses a new code', async () => {
    const post = vi.fn(async () =>
      errorReply(429, { code: 'RATE_LIMITED', message: 'Too many requests.', retryAfterSeconds: 120 })
    );
    const { user } = renderApp({ entry: FROM_FORGOT, post });
    await resend(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Too many requests.');
    expect(alert).not.toHaveTextContent('Please try again');
    expect(screen.getByText('You can ask for another code in 2 minutes.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send a new code' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('keeps what was already typed when a new code is requested', async () => {
    const post = vi.fn(async () => okReply({ message: 'sent' }, 202));
    const { user } = renderApp({ entry: FROM_FORGOT, post });
    await user.type(await screen.findByLabelText('Reset code'), '1234 5678');
    await resend(user);

    await screen.findByText(/we have sent a new password reset code/);
    expect(screen.getByLabelText('Reset code')).toHaveValue('1234 5678');
  });
});