import Page from '../../components/Page.jsx';
import Alert from '../../components/Alert.jsx';

export default function TermsPage() {
  return (
    <Page title="Terms and Conditions">
      <Alert variant="info">
        This page is a draft placeholder. It is not final legal text.
      </Alert>
      <p>
        The Terms and Conditions for OnVendorsite have not been written yet. They will be prepared
        with a qualified Nigerian lawyer before the marketplace opens. Until then, nothing on this
        page is a legal statement, and you should not rely on it.
      </p>
      <p>
        The version recorded when you create an account is called draft-0. That name marks this
        placeholder.
      </p>
    </Page>
  );
}