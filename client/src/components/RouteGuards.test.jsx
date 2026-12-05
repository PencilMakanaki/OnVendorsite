import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router';
import { AuthProvider, useAuth } from '../context/AuthContext.jsx';
import { RequireSignedIn, RedirectIfSignedIn } from './RouteGuards.jsx';
import { idleApi, signedOutApi, signedInApi, pendingApi } from '../test/fake-api.js';

function Where({ label }) {
  const { state } = useLocation();
  return (
    <p>
      {label}
      {state?.from ? ` from ${state.from}` : ''}
    </p>
  );
}

function LogoutButton() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  return <button onClick={() => logout(() => navigate('/home'))}>out</button>;
}

function renderAt(path, api) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider api={api}>
        <Routes>
          <Route
            path="/login"
            element={
              <RedirectIfSignedIn>
                <Where label="LOGIN" />
              </RedirectIfSignedIn>
            }
          />
          <Route path="/login/verify" element={<Where label="VERIFY" />} />
          <Route
            path="/account"
            element={
              <RequireSignedIn>
                <Where label="ACCOUNT" />
                <LogoutButton />
              </RequireSignedIn>
            }
          />
          <Route
            path="/home"
            element={
              <>
                <Where label="HOME" />
                <Link to="/account">back</Link>
              </>
            }
          />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('route guards', () => {
  it('show a loading note, and none of the page, until the server has answered', () => {
    renderAt('/account', idleApi());
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByText('ACCOUNT')).not.toBeInTheDocument();
  });

  it('send a signed-out visitor from a guarded page to login, remembering the page', async () => {
    renderAt('/account?tab=1', signedOutApi());
    expect(await screen.findByText('LOGIN from /account?tab=1')).toBeInTheDocument();
  });

  it('let a signed-in person into a guarded page', async () => {
    renderAt('/account', signedInApi());
    expect(await screen.findByText('ACCOUNT')).toBeInTheDocument();
  });

  it('send a signed-in person away from the login page to the account page', async () => {
    renderAt('/login', signedInApi());
    expect(await screen.findByText('ACCOUNT')).toBeInTheDocument();
  });

  it('send a half-open session from a guarded page to the second step', async () => {
    renderAt('/account', pendingApi());
    expect(await screen.findByText('VERIFY from /account')).toBeInTheDocument();
  });

  it('send a half-open session from the login page to the second step', async () => {
    renderAt('/login', pendingApi());
    expect(await screen.findByText('VERIFY')).toBeInTheDocument();
  });

  it('show the login page to a signed-out visitor', async () => {
    renderAt('/login', signedOutApi());
    expect(await screen.findByText('LOGIN')).toBeInTheDocument();
  });

  it('let someone who chose to log out reach their destination, then guard again', async () => {
    const user = userEvent.setup();
    renderAt('/account', signedInApi());

    await user.click(await screen.findByRole('button', { name: 'out' }));
    expect(await screen.findByText('HOME')).toBeInTheDocument();
    expect(screen.queryByText(/LOGIN/)).not.toBeInTheDocument();

    // The page is gone, so the guard is back to normal for the next visit.
    await user.click(screen.getByRole('link', { name: 'back' }));
    expect(await screen.findByText('LOGIN from /account')).toBeInTheDocument();
  });
});