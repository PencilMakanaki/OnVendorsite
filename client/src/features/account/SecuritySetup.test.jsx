import { describe, it, expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { renderApp } from '../../test/render-app.jsx';
import { checkAccessibility } from '../../test/axe.js';
import { signedInApi, okReply, errorReply, sessionData, customerUser } from '../../test/fake-api.js';

const SETUP = {
  secret: 'abcdefghabcdefgh',
  secretDisplay: 'abcd efgh abcd efgh',
  otpauthUri: 'otpauth://totp/OnVendorsite:ada%40example.com?secret=abcdefghabcdefgh&issuer=OnVendorsite',
};
const CODES = Array.from({ length: 10 }, (_, i) => `code-${String(i).padStart(2, '0')}-aaaa-bbbb`);

// The session reads as "off" the first time and as "on" after that, like the real
// server does once two-step verification has been turned on.
function makeApi(special = {}) {
  const handler = async (path, body) => {
    if (special[path]) return special[path](body);
    if (path === '/auth/mfa/setup') return okReply(SETUP);
    if (path === '/auth/mfa/enable') return okReply({ message: 'on', recoveryCodes: CODES });
    return okReply({});
  };
  const api = signedInApi(handler);
  let reads = 0;
  api.get.mockImplementation(async () => {
    reads += 1;
    return okReply(sessionData({ user: { ...customerUser, mfaEnabled: reads > 1 } }));
  });
  return api;
}

const start = async (user) =>
  user.click(await screen.findByRole('button', { name: 'Set up two-step verification' }));

async function reachSetup(user) {
  await start(user);
  await screen.findByText(SETUP.secretDisplay);
}

const turnOn = (user) => user.click(screen.getByRole('button', { name: 'Turn on two-step verification' }));

async function reachRecovery(user) {
  await reachSetup(user);
  await user.type(screen.getByLabelText('Verification code'), '123456');
  await turnOn(user);
  await screen.findByRole('heading', { level: 2, name: 'Save your recovery codes' });
}

describe('turning two-step verification on', () => {
  it('starts with it off, warns about other devices and offers to set it up', async () => {
    renderApp({ entry: '/account/security', api: makeApi() });
    expect(await screen.findByRole('heading', { level: 1, name: 'Two-step verification' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Two-step verification is off' })).toBeInTheDocument();
    expect(screen.getByText(/logs you out of every other device/)).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Two-step verification | OnVendorsite'));
  });

  it('asks the server for a key and shows it as plain text, with a setup link', async () => {
    const api = makeApi();
    const { user } = renderApp({ entry: '/account/security', api });
    await reachSetup(user);

    expect(api.post).toHaveBeenCalledWith('/auth/mfa/setup', {});
    expect(screen.getByText(SETUP.secretDisplay).tagName).toBe('CODE');
    expect(screen.getByRole('link', { name: /Open the setup link/ })).toHaveAttribute('href', SETUP.otpauthUri);
    expect(screen.getByLabelText('Verification code')).toHaveAttribute('autocomplete', 'one-time-code');
  });

  it('asks for a 6-digit code before asking the server to turn it on', async () => {
    const api = makeApi();
    const { user } = renderApp({ entry: '/account/security', api });
    await reachSetup(user);
    await turnOn(user);

    expect(screen.getByRole('link', { name: 'Enter the 6-digit code from your authenticator app' })).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it('shows the server message on the code field when the code is wrong, and stays on the step', async () => {
    const api = makeApi({
      '/auth/mfa/enable': () => errorReply(400, { code: 'INVALID_MFA_CODE', message: 'The code is incorrect.' }),
    });
    const { user } = renderApp({ entry: '/account/security', api });
    await reachSetup(user);
    await user.type(screen.getByLabelText('Verification code'), '654321');
    await turnOn(user);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('Verification code')).toHaveAccessibleDescription(/The code is incorrect/);
    expect(screen.getByRole('heading', { level: 2, name: 'Add this account to your authenticator app' })).toBeInTheDocument();
  });

  it('shows the wait and holds the button when the server asks for a pause', async () => {
    const api = makeApi({
      '/auth/mfa/enable': () =>
        errorReply(429, {
          code: 'TOO_MANY_ATTEMPTS',
          message: 'Too many failed attempts. Please wait before trying again.',
          retryAfterSeconds: 30,
        }),
    });
    const { user } = renderApp({ entry: '/account/security', api });
    await reachSetup(user);
    await user.type(screen.getByLabelText('Verification code'), '654321');
    await turnOn(user);

    expect(
      await screen.findByText('You can try again in 30 seconds.', { selector: 'p:not([role="status"])' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn on two-step verification' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('shows the recovery codes once the code is right, drops the key and moves focus', async () => {
    const { user } = renderApp({ entry: '/account/security', api: makeApi() });
    await reachRecovery(user);

    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(expect.arrayContaining(CODES));
    expect(screen.queryByText(SETUP.secretDisplay)).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Two-step verification' })).toHaveFocus()
    );
  });

  it('will not continue until the recovery codes are confirmed as saved', async () => {
    const api = makeApi();
    const { user } = renderApp({ entry: '/account/security', api });
    await reachRecovery(user);
    await user.click(screen.getByRole('button', { name: 'I have saved them, continue' }));

    expect(screen.getByRole('checkbox', { name: 'I have saved my recovery codes' })).toHaveFocus();
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('reloads the session and shows it as on after continuing', async () => {
    const api = makeApi();
    const { user } = renderApp({ entry: '/account/security', api });
    await reachRecovery(user);
    await user.click(screen.getByRole('checkbox', { name: 'I have saved my recovery codes' }));
    await user.click(screen.getByRole('button', { name: 'I have saved them, continue' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Two-step verification is on' })).toBeInTheDocument();
    expect(screen.getByText('Two-step verification is on. Your other devices were logged out.')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('goes back to the start when setup is cancelled, throwing the key away', async () => {
    const { user } = renderApp({ entry: '/account/security', api: makeApi() });
    await reachSetup(user);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(await screen.findByRole('button', { name: 'Set up two-step verification' })).toBeInTheDocument();
    expect(screen.queryByText(SETUP.secretDisplay)).not.toBeInTheDocument();
  });

  it('recovers when the server says it is already on', async () => {
    const api = makeApi({
      '/auth/mfa/setup': () =>
        errorReply(409, { code: 'MFA_ALREADY_ENABLED', message: 'Two-step verification is already turned on.' }),
    });
    const { user } = renderApp({ entry: '/account/security', api });
    await start(user);

    expect(await screen.findByRole('heading', { level: 2, name: 'Two-step verification is on' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Two-step verification is already turned on.');
  });

  it('has no automatic accessibility violations in each step', async () => {
    const { user, container } = renderApp({ entry: '/account/security', api: makeApi() });
    await screen.findByRole('button', { name: 'Set up two-step verification' });
    expect(await checkAccessibility(container)).toEqual([]);

    await start(user);
    await screen.findByText(SETUP.secretDisplay);
    expect(await checkAccessibility(container)).toEqual([]);

    await user.type(screen.getByLabelText('Verification code'), '123456');
    await turnOn(user);
    await screen.findByRole('heading', { level: 2, name: 'Save your recovery codes' });
    expect(await checkAccessibility(container)).toEqual([]);
  });
});