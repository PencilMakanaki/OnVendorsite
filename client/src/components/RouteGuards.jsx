import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { safeReturnPath } from '../features/account/safe-path.js';

function Loading() {
  return (
    <div role="status">
      <p>Loading…</p>
    </div>
  );
}

// Convenience only: the server checks every request again (decision 76).
export function RequireSignedIn({ children }) {
  const { status, signedOutOnPurpose, acknowledgeSignOut } = useAuth();
  const location = useLocation();

  // A person who just chose to log out is on their way home, so the guard must not
  // send them to /login first. The flag is cleared when this page goes away
  // (decision 80).
  useEffect(() => {
    if (!signedOutOnPurpose) return undefined;
    return () => acknowledgeSignOut();
  }, [signedOutOnPurpose, acknowledgeSignOut]);

  if (status === 'loading') return <Loading />;
  if (status === 'signedOut' && signedOutOnPurpose) return null;

  const from = location.pathname + location.search;
  if (status === 'signedOut') return <Navigate to="/login" replace state={{ from }} />;
  if (status === 'pendingMfa') return <Navigate to="/login/verify" replace state={{ from }} />;
  return children;
}

// "to" is where a signed-in person goes instead (the vendor portal sends them home).
// Someone who came from a guarded page goes back there: right after a login this guard
// redirects before the login page does, so both must choose the same place.
export function RedirectIfSignedIn({ to = '/account', children }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <Loading />;
  if (status === 'signedIn') {
    return <Navigate to={safeReturnPath(location.state?.from, to)} replace />;
  }
  if (status === 'pendingMfa') {
    return <Navigate to="/login/verify" replace state={location.state} />;
  }
  return children;
}