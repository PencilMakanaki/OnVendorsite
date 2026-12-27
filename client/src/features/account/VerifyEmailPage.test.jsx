import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import VerifyEmailPage from './VerifyEmailPage.jsx';
import { checkAccessibility } from '../../test/axe.js';

const okResult = { ok: true, status: 200, data: { message: 'ok' } };
const failResult = (status, error) => ({ ok: false, status, error });
const FROM_REGISTER = { pathname: '/verify-email', state: { email: 'ada@example.com', justRegistered: true } };

function setup(post = vi.fn(async () => okResult), entry = FROM_REGISTER, userOptions) {
  const user = userEvent.setup(userOptions);
  const view = render(
    <MemoryRouter initialEntries={[entry]}>
      <VerifyEmailPage api={{ post }} />
    </MemoryRouter>
  );
  return { user, post, ...view };
}

const verify = (user) => user.click(screen.getByRole('button', { name: 'Verify email' }));
const resend = (user) => user.click(screen.getByRole('button', { name: 'Send a new code' }));

afterEach(() => {
  vi.useRealTimers();
});

describe('VerifyEmailPage', () => {
  it('fills in the email and explains the neutral message after registering', () => {
    setup();
    expect(screen.getByLabelText('Email address')).toHaveValue('ada@example.com');
    expect(
      screen.getByText('If this email can be registered, we have sent a verification code to it.')
    ).toBeInTheDocument();
    expect(document.title).toBe('Verify your email | OnVendorsite');
  });

  it('asks for the email when the person arrives without one', () => {
    setup(undefined, '/verify-email');
    expect(screen.getByLabelText('Email address')).toHaveValue('');
    expect(screen.queryByText(/we have sent a verification code/)).not.toBeInTheDocument();
  });

  it('takes a numeric code and offers one-time-code autofill', () => {
    setup();
    const field = screen.getByLabelText('Verification code');
    expect(field).toHaveAttribute('inputmode', 'numeric');
    expect(field).toHaveAttribute('autocomplete', 'one-time-code');
  });

  it('shows a summary and takes focus when the form is empty', async () => {
    const { user, post } = setup(undefined, '/verify-email');
    await verify(user);

    const summary = screen.getByRole('alert');
    expect(summary).toHaveFocus();
    expect(within(summary).getAllByRole('link')).toHaveLength(2);
    expect(post).not.toHaveBeenCalled();
  });

  it('rejects a code that is not 6 digits before asking the server', async () => {
    const { user, post } = setup();
    await user.type(screen.getByLabelText('Verification code'), '12345');
    await verify(user);

    expect(screen.getByRole('link', { name: 'Enter the 6-digit code from your email' })).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('sends the code without spaces, then shows the success message and moves focus', async () => {
    const { user, post } = setup();
    await user.type(screen.getByLabelText('Verification code'), '123 456');
    await verify(user);

    expect(post).toHaveBeenCalledWith(
      '/auth/verify-email',
      { email: 'ada@example.com', code: '123456' },
      { authenticated: false }
    );
    const heading = await screen.findByRole('heading', { level: 1, name: 'Email verified' });
    expect(heading).toHaveFocus();
    expect(document.title).toBe('Email verified | OnVendorsite');
    expect(screen.getByRole('status')).toHaveTextContent('Your email address is verified');
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('shows the server message on the code field when the code is wrong', async () => {
    const post = vi.fn(async () =>
      failResult(400, {
        code: 'INVALID_OR_EXPIRED_CODE',
        message: 'The code is invalid or has expired. You can request a new code.',
      })
    );
    const { user } = setup(post);
    await user.type(screen.getByLabelText('Verification code'), '654321');
    await verify(user);

    const summary = await screen.findByRole('alert');
    expect(summary).toHaveFocus();
    expect(screen.getByLabelText('Verification code')).toHaveAccessibleDescription(/invalid or has expired/);
    expect(screen.getByRole('heading', { level: 1, name: 'Verify your email' })).toBeInTheDocument();
  });

  it('says how long to wait when the server asks for a pause on verifying', async () => {
    const post = vi.fn(async () =>
      failResult(429, { code: 'RATE_LIMITED', message: 'Too many requests.', retryAfterSeconds: 45 })
    );
    const { user } = setup(post);
    await user.type(screen.getByLabelText('Verification code'), '123456');
    await verify(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Please try again in 45 seconds.');
  });

  it('asks for a new code, shows a neutral note, starts a wait and refuses a second click', async () => {
    const { user, post } = setup();
    await resend(user);

    expect(post).toHaveBeenCalledWith('/auth/resend-verification', { email: 'ada@example.com' }, { authenticated: false });
    expect(await screen.findByText(/we have sent a new code to it/)).toBeInTheDocument();
    expect(screen.getByText('You can ask for a new code in 60 seconds.')).toBeInTheDocument();
    expect(screen.getByText(/You can ask for another code in \d+ seconds\./)).toBeInTheDocument();

    const button = screen.getByRole('button', { name: 'Send a new code' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('needs an email before it can send a new code', async () => {
    const { user, post } = setup(undefined, '/verify-email');
    await resend(user);

    expect(screen.getByRole('alert')).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Enter your email address' })).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('uses the wait the server asks for when it refuses a new code', async () => {
    const post = vi.fn(async () =>
      failResult(429, { code: 'RATE_LIMITED', message: 'Too many requests.', retryAfterSeconds: 120 })
    );
    const { user } = setup(post);
    await resend(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Please try again in 2 minutes.');
    expect(screen.getByRole('button', { name: 'Send a new code' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('counts down and then allows another request', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user } = setup(undefined, FROM_REGISTER, { advanceTimers: vi.advanceTimersByTime });
    await resend(user);
    expect(await screen.findByText(/we have sent a new code to it/)).toBeInTheDocument();

    for (let tick = 0; tick < 70; tick += 1) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }

    expect(screen.getByText('You can now ask for a new code.')).toBeInTheDocument();
    expect(screen.queryByText(/You can ask for another code/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send a new code' })).not.toHaveAttribute('aria-disabled');
  });

  it('has no automatic accessibility violations, with and without errors', async () => {
    const { user, container } = setup(undefined, '/verify-email');
    expect(await checkAccessibility(container)).toEqual([]);

    await verify(user);
    expect(await checkAccessibility(container)).toEqual([]);
  });
});