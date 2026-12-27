import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { renderApp } from '../../test/render-app.jsx';
import { checkAccessibility } from '../../test/axe.js';
import { signedInApi, okReply, errorReply, sessionData, customerUser } from '../../test/fake-api.js';

const NEW_CODES = ['new1-aaaa-bbbb-cccc', 'new2-aaaa-bbbb-cccc', 'new3-aaaa-bbbb-cccc'];
const REGEN = 'Get new recovery codes';
const DISABLE = 'Turn off two-step verification';

// The first read says "on". After that it says "on" or "off", as chosen.
function enrolledApi(special = {}, { onAfterReload = true } = {}) {
  const handler = async (path, body) => {
    if (special[path]) return special[path](body);
    if (path === '/auth/mfa/regenerate-recovery-codes') {
      return okReply({ message: 'ok', recoveryCodes: NEW_CODES });
    }
    if (path === '/auth/mfa/disable') return okReply({ message: 'off' });
    return okReply({});
  };
  const api = signedInApi(handler, { user: { ...customerUser, mfaEnabled: true } });
  let reads = 0;
  api.get.mockImplementation(async () => {
    reads += 1;
    const enrolled = reads === 1 ? true : onAfterReload;
    return okReply(sessionData({ user: { ...customerUser, mfaEnabled: enrolled } }));
  });
  return api;
}

const region = (name) => within(screen.getByRole('region', { name }));

async function fill(user, name, password = 'a-long-test-password', code = '123456') {
  const area = region(name);
  await user.type(area.getByLabelText('Password'), password);
  await user.type(area.getByLabelText('Verification code'), code);
  return area;
}

describe('managing two-step verification', () => {
  it('shows it as on, with a form for new recovery codes and one for turning it off', async () => {
    renderApp({ entry: '/account/security', api: enrolledApi() });
    expect(await screen.findByRole('heading', { level: 2, name: 'Two-step verification is on' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: REGEN })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: DISABLE })).toBeInTheDocument();
  });

  it('asks for the password and a code before getting new recovery codes', async () => {
    const api = enrolledApi();
    const { user } = renderApp({ entry: '/account/security', api });
    await screen.findByRole('region', { name: REGEN });
    await user.click(region(REGEN).getByRole('button', { name: REGEN }));

    expect(region(REGEN).getByRole('link', { name: 'Enter your password' })).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('sends both, shows the new codes, and goes back to the on state after saving them', async () => {
    const api = enrolledApi({}, { onAfterReload: true });
    const { user } = renderApp({ entry: '/account/security', api });
    await screen.findByRole('region', { name: REGEN });
    const area = await fill(user, REGEN);
    await user.click(area.getByRole('button', { name: REGEN }));

    expect(api.post).toHaveBeenCalledWith('/auth/mfa/regenerate-recovery-codes', {
      password: 'a-long-test-password',
      code: '123456',
    });
    expect(await screen.findByRole('heading', { level: 2, name: 'Save your recovery codes' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(
      expect.arrayContaining(NEW_CODES)
    );

    await user.click(screen.getByRole('checkbox', { name: 'I have saved my recovery codes' }));
    await user.click(screen.getByRole('button', { name: 'I have saved them, continue' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Two-step verification is on' })).toBeInTheDocument();
    expect(screen.getByText('Your new recovery codes are saved. The old ones no longer work.')).toBeInTheDocument();
  });

  it('shows the server message when the password or code is wrong, and keeps the form', async () => {
    const api = enrolledApi({
      '/auth/mfa/regenerate-recovery-codes': () =>
        errorReply(400, { code: 'VERIFICATION_FAILED', message: 'The password or code is incorrect.' }),
    });
    const { user } = renderApp({ entry: '/account/security', api });
    await screen.findByRole('region', { name: REGEN });
    const area = await fill(user, REGEN);
    await user.click(area.getByRole('button', { name: REGEN }));

    expect(await region(REGEN).findByRole('alert')).toHaveTextContent('The password or code is incorrect.');
    expect(screen.getByRole('heading', { level: 2, name: 'Two-step verification is on' })).toBeInTheDocument();
  });

  it('holds the button while the server asks for a pause', async () => {
    const api = enrolledApi({
      '/auth/mfa/disable': () =>
        errorReply(429, {
          code: 'TOO_MANY_ATTEMPTS',
          message: 'Too many failed attempts. Please wait before trying again.',
          retryAfterSeconds: 45,
        }),
    });
    const { user } = renderApp({ entry: '/account/security', api });
    await screen.findByRole('region', { name: DISABLE });
    const area = await fill(user, DISABLE);
    await user.click(area.getByRole('button', { name: 'Turn off' }));

    expect(
      await region(DISABLE).findByText('You can try again in 45 seconds.', { selector: 'p:not([role="status"])' })
    ).toBeInTheDocument();
    expect(region(DISABLE).getByRole('button', { name: 'Turn off' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('warns that turning it off logs out the other devices, before asking', async () => {
    renderApp({ entry: '/account/security', api: enrolledApi() });
    await screen.findByRole('region', { name: DISABLE });
    expect(region(DISABLE).getByText(/logs you out of all your other devices/)).toBeInTheDocument();
  });

  it('turns it off with the password and a code, then shows it as off with a notice', async () => {
    const api = enrolledApi({}, { onAfterReload: false });
    const { user } = renderApp({ entry: '/account/security', api });
    await screen.findByRole('region', { name: DISABLE });
    const area = await fill(user, DISABLE);
    await user.click(area.getByRole('button', { name: 'Turn off' }));

    expect(api.post).toHaveBeenCalledWith('/auth/mfa/disable', {
      password: 'a-long-test-password',
      code: '123456',
    });
    expect(await screen.findByRole('heading', { level: 2, name: 'Two-step verification is off' })).toBeInTheDocument();
    expect(screen.getByText('Two-step verification is off. Your other devices were logged out.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set up two-step verification' })).toBeInTheDocument();
  });

  it('sends a signed-out visitor to the login page', async () => {
    renderApp({ entry: '/account/security' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
  });

  it('is reached from the account page, and focus moves to the new heading', async () => {
    const { user } = renderApp({ entry: '/account', api: enrolledApi() });
    await user.click(await screen.findByRole('link', { name: 'Manage two-step verification' }));

    const heading = await screen.findByRole('heading', { level: 1, name: 'Two-step verification' });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it('has no automatic accessibility violations, with and without errors', async () => {
    const { user, container } = renderApp({ entry: '/account/security', api: enrolledApi() });
    await screen.findByRole('region', { name: REGEN });
    expect(await checkAccessibility(container)).toEqual([]);

    await user.click(region(REGEN).getByRole('button', { name: REGEN }));
    await user.click(region(DISABLE).getByRole('button', { name: 'Turn off' }));
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
