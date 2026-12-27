import Page from '../../components/Page.jsx';
import Alert from '../../components/Alert.jsx';

export default function PrivacyPage() {
  return (
    <Page title="Privacy Policy">
      <Alert variant="info">
        This page is a draft placeholder. It is not final legal text.
      </Alert>
      <p>
        The Privacy Policy for OnVendorsite has not been written yet. It is meant to explain what
        personal information we collect, why we collect it, how long we keep it and what choices you
        have. It will be prepared with a qualified Nigerian lawyer before the marketplace opens.
        Until then, nothing on this page is a legal statement, and you should not rely on it.
      </p>
      <p>
        The version recorded when you create an account is called draft-0. That name marks this
        placeholder.
      </p>
    </Page>
  );
}