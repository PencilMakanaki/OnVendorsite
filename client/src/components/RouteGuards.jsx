import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';

function Loading() {
  return (
    <div role="status">
      <p>Loading…</p>
    </div>
  );
}

// Convenience only: the server checks every request again (decision 76).
export function RequireSignedIn({ children }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <Loading />;

  const from = location.pathname + location.search;
  if (status === 'signedOut') return <Navigate to="/login" replace state={{ from }} />;
  if (status === 'pendingMfa') return <Navigate to="/login/verify" replace state={{ from }} />;
  return children;
}

export function RedirectIfSignedIn({ children }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <Loading />;
  if (status === 'signedIn') return <Navigate to="/account" replace />;
  if (status === 'pendingMfa') {
    return <Navigate to="/login/verify" replace state={location.state} />;
  }
  return children;
}