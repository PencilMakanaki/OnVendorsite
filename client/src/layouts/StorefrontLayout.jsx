import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import Button from '../components/Button.jsx';
import { useAuth } from '../context/AuthContext.jsx';

function AccountLinks() {
  const { status, logout } = useAuth();
  const navigate = useNavigate();

  // Nothing shows until the first session check has finished, so the links
  // do not flash from one state to the other.
  if (status === 'loading') return null;

  if (status === 'signedIn') {
    return (
      <>
        <li>
          <NavLink to="/account">Account</NavLink>
        </li>
        <li>
          <Button variant="secondary" onClick={() => logout(() => navigate('/'))}>
            Log out
          </Button>
        </li>
      </>
    );
  }

  return (
    <>
      <li>
        <NavLink to="/login">Log in</NavLink>
      </li>
      <li>
        <NavLink to="/register">Create account</NavLink>
      </li>
    </>
  );
}

export default function StorefrontLayout() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="site-header">
        <div className="container site-header__inner">
          <Link className="wordmark" to="/">
            OnVendorsite
          </Link>
          <nav aria-label="Main" className="site-nav">
            <ul>
              <li>
                <NavLink to="/" end>
                  Home
                </NavLink>
              </li>
              <li>
                <NavLink to="/about">About Us</NavLink>
              </li>
              <AccountLinks />
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="container site-main">
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container">
          <nav aria-label="Legal" className="footer-nav">
            <ul>
              <li>
                <Link to="/terms">Terms and Conditions</Link>
              </li>
              <li>
                <Link to="/privacy">Privacy Policy</Link>
              </li>
            </ul>
          </nav>
          <p>OnVendorsite. One Marketplace. Multiple Businesses. More Opportunities.</p>
        </div>
      </footer>
    </>
  );
}