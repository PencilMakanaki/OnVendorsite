import { Link } from 'react-router';
import Page from '../../components/Page.jsx';

export default function NotFoundPage() {
  return (
    <Page title="Page not found">
      <p>We could not find that page.</p>
      <p>
        <Link to="/">Go to the home page</Link>
      </p>
    </Page>
  );
}