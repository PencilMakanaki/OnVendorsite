import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import App from '../../App.jsx';
import { checkAccessibility } from '../../test/axe.js';
import { pendingApi, signedOutApi, okReply, errorReply, sessionData } from '../../test/fake-api.js';

function setup({ post, api = pendingApi(post) } = {}) {
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={['/login/verify']}>
      <App api={api} />
    </MemoryRouter>
  );
  return { user, api, ...view };
}

const codeField = () => screen.findByLabelText('Verification code');
const submit = (user) => user.click(screen.getByRole('button', { name: 'Continue' }));

describe('MfaStepPage', () => {
  it('asks for a numeric one-time code, with its own title', async () => {
    setup();
    const field = await codeField();
    expect(field).toHaveAttribute('inputmode', 'numeric');
    expect(field).toHaveAttribute('autocomplete', 'one-time-code');
    expect(document.title).toBe('Verification code | OnVendorsite');
  });

  it('rejects a code that is not 6 digits before asking the server', async () => {
    const { user, api } = setup();
    await user.type(await codeField(), '12345');
    await submit(user);

    expect(screen.getByRole('alert')).toHaveFocus();
    expect(
      screen.getByRole('link', { name: 'Enter the 6-digit code from your authenticator app' })
    ).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('sends the code, finishes the login and goes to the account page', async () => {
    const post = vi.fn(async () => okReply(sessionData()));
    const { user } = setup({ post });
    await user.type(await codeField(), '123 456');
    await submit(user);

    expect(await screen.findByRole('heading', { level: 1, name: 'Your account' })).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/auth/mfa/verify', { code: '123456' });
  });

  it('shows the server message on the field when the code is wrong', async () => {
    const post = vi.fn(async () =>
      errorReply(400, { code: 'INVALID_MFA_CODE', message: 'The code is incorrect.' })
    );
    const { user } = setup({ post });
    await user.type(await codeField(), '654321');
    await submit(user);

    expect(await screen.findByRole('alert')).toHaveFocus();
    expect(screen.getByLabelText('Verification code')).toHaveAccessibleDescription(/The code is incorrect/);
    expect(screen.getByRole('heading', { level: 1, name: 'Enter your verification code' })).toBeInTheDocument();
  });

  it('shows the wait the server asks for and holds the button', async () => {
    const post = vi.fn(async () =>
      errorReply(429, {
        code: 'TOO_MANY_ATTEMPTS',
        message: 'Too many failed attempts. Please wait before trying again.',
        retryAfterSeconds: 30,
      })
    );
    const { user } = setup({ post });
    await user.type(await codeField(), '654321');
    await submit(user);

    expect(await screen.findByText('You can try again in 30 seconds.', { selector: 'p:not([role="status"])' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('switches to a recovery code and back, clearing the field', async () => {
    const { user } = setup();
    await user.type(await codeField(), '123456');

    await user.click(screen.getByRole('button', { name: 'Use a recovery code instead' }));
    const recovery = screen.getByLabelText('Recovery code');
    expect(recovery).toHaveValue('');
    expect(recovery).not.toHaveAttribute('inputmode');

    await user.click(screen.getByRole('button', { name: 'Use my authenticator app instead' }));
    expect(screen.getByLabelText('Verification code')).toHaveValue('');
  });

  it('sends a recovery code to the recovery address', async () => {
    const post = vi.fn(async () => okReply(sessionData()));
    const { user } = setup({ post });
    await codeField();
    await user.click(screen.getByRole('button', { name: 'Use a recovery code instead' }));
    await user.type(screen.getByLabelText('Recovery code'), 'abcd-efgh-jkmn-pqrs');
    await submit(user);

    expect(await screen.findByRole('heading', { level: 1, name: 'Your account' })).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/auth/mfa/recovery', { code: 'abcd-efgh-jkmn-pqrs' });
  });

  it('asks for a recovery code before sending an empty one', async () => {
    const { user, api } = setup();
    await codeField();
    await user.click(screen.getByRole('button', { name: 'Use a recovery code instead' }));
    await submit(user);

    expect(screen.getByRole('link', { name: 'Enter one of your recovery codes' })).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('says the login has ended when the server ends the half-open session', async () => {
    const post = vi.fn(async () => errorReply(401, { code: 'UNAUTHENTICATED', message: 'Please log in.' }));
    const { user } = setup({ post });
    await user.type(await codeField(), '123456');
    await submit(user);

    const heading = await screen.findByRole('heading', { level: 1, name: 'Your login has ended' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByRole('link', { name: 'Go to the login page' })).toHaveAttribute('href', '/login');
  });

  it('says the same thing to a visitor who was never logged in', async () => {
    setup({ api: signedOutApi() });
    expect(await screen.findByRole('heading', { level: 1, name: 'Your login has ended' })).toBeInTheDocument();
  });

  it('has no automatic accessibility violations, with and without errors', async () => {
    const { user, container } = setup();
    await codeField();
    expect(await checkAccessibility(container)).toEqual([]);

    await submit(user);
    expect(await checkAccessibility(container)).toEqual([]);
  });
});