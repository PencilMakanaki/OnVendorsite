import { describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider, useAuth } from './AuthContext.jsx';

const user = {
  id: '1',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Obi',
  role: 'customer',
  permissions: [],
  mfaEnabled: false,
  mfaRequired: false,
};

const sessionData = (stage = 'complete') => ({
  user,
  portal: 'storefront',
  csrfToken: 't',
  mfa: { stage, enrolled: false, required: false },
});

const signedInReply = (stage) => ({ ok: true, status: 200, data: sessionData(stage) });
const failedReply = (status, code) => ({ ok: false, status, error: { code, message: code } });

function fakeApi(sessionReply) {
  let lost = () => {};
  return {
    get: vi.fn(async () => sessionReply),
    post: vi.fn(async () => ({ ok: true, status: 200, data: { message: 'Logged out.' } })),
    clearSession: vi.fn(),
    onSessionLost: vi.fn((callback) => {
      lost = callback;
      return () => {};
    }),
    triggerLost: () => lost(),
  };
}

function Probe() {
  const auth = useAuth();
  return (
    <div>
      <p data-testid="status">{auth.status}</p>
      <p data-testid="email">{auth.user?.email ?? 'nobody'}</p>
      <p data-testid="problem">{String(auth.connectionProblem)}</p>
      <button onClick={() => auth.applySession(sessionData('complete'))}>apply</button>
      <button onClick={() => auth.logout()}>logout</button>
    </div>
  );
}

function renderWith(api) {
  return render(
    <AuthProvider api={api}>
      <Probe />
    </AuthProvider>
  );
}

describe('AuthProvider', () => {
  it('starts loading, then shows a signed-in user', async () => {
    renderWith(fakeApi(signedInReply('complete')));
    expect(screen.getByTestId('status')).toHaveTextContent('loading');

    expect(await screen.findByText('signedIn')).toBeInTheDocument();
    expect(screen.getByTestId('email')).toHaveTextContent('ada@example.com');
  });

  it('shows a half-open session as pendingMfa', async () => {
    renderWith(fakeApi(signedInReply('pending')));
    expect(await screen.findByText('pendingMfa')).toBeInTheDocument();
  });

  it('shows signedOut when the server says nobody is signed in', async () => {
    renderWith(fakeApi(failedReply(401, 'UNAUTHENTICATED')));
    expect(await screen.findByText('signedOut')).toBeInTheDocument();
    expect(screen.getByTestId('email')).toHaveTextContent('nobody');
    expect(screen.getByTestId('problem')).toHaveTextContent('false');
  });

  it('flags a connection problem when the server cannot be reached', async () => {
    renderWith(fakeApi(failedReply(0, 'NETWORK')));
    expect(await screen.findByText('signedOut')).toBeInTheDocument();
    expect(screen.getByTestId('problem')).toHaveTextContent('true');
  });

  it('signs out when the API client reports a lost session', async () => {
    const api = fakeApi(signedInReply('complete'));
    renderWith(api);
    await screen.findByText('signedIn');

    act(() => api.triggerLost());
    expect(await screen.findByText('signedOut')).toBeInTheDocument();
  });

  it('switches to the new state when a screen applies a session', async () => {
    const user_ = userEvent.setup();
    renderWith(fakeApi(failedReply(401, 'UNAUTHENTICATED')));
    await screen.findByText('signedOut');

    await user_.click(screen.getByRole('button', { name: 'apply' }));
    expect(await screen.findByText('signedIn')).toBeInTheDocument();
    expect(screen.getByTestId('email')).toHaveTextContent('ada@example.com');
  });

  it('logs out through the API, clears the client and signs out', async () => {
    const user_ = userEvent.setup();
    const api = fakeApi(signedInReply('complete'));
    renderWith(api);
    await screen.findByText('signedIn');

    await user_.click(screen.getByRole('button', { name: 'logout' }));
    expect(await screen.findByText('signedOut')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/auth/logout', undefined, { authenticated: false });
    expect(api.clearSession).toHaveBeenCalledTimes(1);
  });

  it('refuses to be used outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow(/AuthProvider/);
    spy.mockRestore();
  });
});
