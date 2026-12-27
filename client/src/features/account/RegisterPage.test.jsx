import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import RegisterPage from './RegisterPage.jsx';
import { checkAccessibility } from '../../test/axe.js';

const okResult = { ok: true, status: 202, data: { message: 'Registration received.' } };
const failResult = (status, error) => ({ ok: false, status, error });

function Landing() {
  const { state } = useLocation();
  return <p>Landed on verify with {state?.email}</p>;
}

function setup(post = vi.fn(async () => okResult)) {
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={['/register']}>
      <Routes>
        <Route path="/register" element={<RegisterPage api={{ post }} />} />
        <Route path="/verify-email" element={<Landing />} />
      </Routes>
    </MemoryRouter>
  );
  return { user, post, ...view };
}

async function fillValid(user) {
  await user.type(screen.getByLabelText('First name'), 'Ada');
  await user.type(screen.getByLabelText('Last name'), 'Obi');
  await user.type(screen.getByLabelText('Email address'), 'ada@example.com');
  await user.type(screen.getByLabelText('Phone number'), '08031234567');
  await user.type(screen.getByLabelText('Password'), 'a-long-test-password');
  await user.type(screen.getByLabelText('Confirm password'), 'a-long-test-password');
  await user.click(screen.getByRole('checkbox', { name: /Terms and Conditions/ }));
  await user.click(screen.getByRole('checkbox', { name: /Privacy Policy/ }));
}

const submit = (user) => user.click(screen.getByRole('button', { name: 'Create account' }));

describe('RegisterPage', () => {
  it('has labelled fields, one heading and its own title', () => {
    setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Create your account' })).toBeInTheDocument();
    expect(document.title).toBe('Create account | OnVendorsite');
    for (const label of ['First name', 'Last name', 'Email address', 'Phone number', 'Password', 'Confirm password']) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByLabelText('Email address')).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'new-password');
  });

  it('shows a summary of every problem and takes focus when the form is empty', async () => {
    const { user, post } = setup();
    await submit(user);

    const summary = screen.getByRole('alert');
    expect(summary).toHaveFocus();
    expect(within(summary).getAllByRole('link')).toHaveLength(8);
    expect(post).not.toHaveBeenCalled();
  });

  it('moves focus to a field when its summary link is used', async () => {
    const { user } = setup();
    await submit(user);
    await user.click(screen.getByRole('link', { name: 'Enter your email address' }));
    expect(screen.getByLabelText('Email address')).toHaveFocus();
  });

  it('says what is wrong with each bad value', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText('Email address'), 'not-an-email');
    await user.type(screen.getByLabelText('Phone number'), '12345');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.type(screen.getByLabelText('Confirm password'), 'different');
    await submit(user);

    const summary = screen.getByRole('alert');
    expect(within(summary).getByRole('link', { name: /right format/ })).toBeInTheDocument();
    expect(within(summary).getByRole('link', { name: /Nigerian number/ })).toBeInTheDocument();
    expect(within(summary).getByRole('link', { name: /at least 10 characters/ })).toBeInTheDocument();
    expect(within(summary).getByRole('link', { name: 'The passwords do not match' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveAccessibleDescription(/right format/);
  });

  it('sends the cleaned values and moves to the verify screen with the email in memory', async () => {
    const { user, post } = setup();
    await fillValid(user);
    await submit(user);

    expect(post).toHaveBeenCalledWith(
      '/auth/register',
      {
        firstName: 'Ada',
        lastName: 'Obi',
        email: 'ada@example.com',
        phone: '08031234567',
        password: 'a-long-test-password',
        passwordConfirmation: 'a-long-test-password',
        acceptTerms: true,
        acceptPrivacy: true,
      },
      { authenticated: false }
    );
    expect(await screen.findByText('Landed on verify with ada@example.com')).toBeInTheDocument();
  });

  it('sends the form only once while it is waiting for the server', async () => {
    let finish;
    const post = vi.fn(() => new Promise((resolve) => (finish = resolve)));
    const { user } = setup(post);
    await fillValid(user);

    await submit(user);
    const button = screen.getByRole('button', { name: 'Create account' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Creating your account…')).toBeInTheDocument();

    await user.click(button);
    expect(post).toHaveBeenCalledTimes(1);

    finish(okResult);
    expect(await screen.findByText(/Landed on verify/)).toBeInTheDocument();
  });

  it('puts the server field errors on the fields and in the summary', async () => {
    const post = vi.fn(async () =>
      failResult(400, {
        code: 'VALIDATION_FAILED',
        message: 'Some fields need attention.',
        fields: { email: 'Email address is not valid.', phone: 'Phone number is too long.' },
      })
    );
    const { user } = setup(post);
    await fillValid(user);
    await submit(user);

    const summary = await screen.findByRole('alert');
    expect(summary).toHaveFocus();
    expect(within(summary).getByRole('link', { name: 'Email address is not valid.' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveAccessibleDescription(/Email address is not valid\./);
    expect(screen.getByLabelText('Phone number')).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows a general error when the server cannot be reached', async () => {
    const post = vi.fn(async () =>
      failResult(0, { code: 'NETWORK', message: 'We could not reach the server. Check your connection and try again.' })
    );
    const { user } = setup(post);
    await fillValid(user);
    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(/We could not reach the server/);
    expect(screen.queryByText('There is a problem')).not.toBeInTheDocument();
  });

  it('says how long to wait when the server asks for a pause', async () => {
    const post = vi.fn(async () =>
      failResult(429, { code: 'RATE_LIMITED', message: 'Too many requests.', retryAfterSeconds: 45 })
    );
    const { user } = setup(post);
    await fillValid(user);
    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Please try again in 45 seconds.');
  });

  it('shows both passwords when asked', async () => {
    const { user } = setup();
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Confirm password')).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('checkbox', { name: 'Show passwords' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('Confirm password')).toHaveAttribute('type', 'text');
  });

  it('allows pasting into a password field', async () => {
    const { user } = setup();
    const field = screen.getByLabelText('Password');
    await user.click(field);
    await user.paste('a-long-test-password');
    expect(field).toHaveValue('a-long-test-password');
  });

  it('opens the legal pages in a new tab, and says so', () => {
    setup();
    const terms = screen.getByRole('link', { name: /Terms and Conditions/ });
    const privacy = screen.getByRole('link', { name: /Privacy Policy/ });
    for (const [link, href] of [[terms, '/terms'], [privacy, '/privacy']]) {
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
      expect(link).toHaveTextContent('(opens in a new tab)');
    }
  });

  it('has no automatic accessibility violations when empty', async () => {
    const { container } = setup();
    expect(await checkAccessibility(container)).toEqual([]);
  });

  it('has no automatic accessibility violations with errors showing', async () => {
    const { user, container } = setup();
    await submit(user);
    expect(await checkAccessibility(container)).toEqual([]);
  });
});