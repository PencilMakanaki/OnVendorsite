import { Link } from 'react-router';
import Page from '../../components/Page.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

export default function HomePage() {
  const { status } = useAuth();

  return (
    <Page title="Welcome to OnVendorsite" documentTitle="Home">
      <p>
        OnVendorsite will be a marketplace connecting customers with businesses across Nigeria. We
        are still building it, so there is nothing to shop for yet.
      </p>
      <p>
        <Link to="/about">Learn more about OnVendorsite</Link>
      </p>
      {status === 'signedOut' && (
        <p>
          You can already <Link to="/register">create an account</Link>.
        </p>
      )}
    </Page>
  );
}