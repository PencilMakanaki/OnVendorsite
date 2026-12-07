import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import Page from '../../components/Page.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

export default function AccountPage() {
  const { user, mfa, logout, logoutAll } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function handleLogout() {
    setBusy(true);
    await logout(() => navigate('/'));
  }

  async function handleLogoutAll() {
    setBusy(true);
    setProblem('');
    const result = await logoutAll(() => navigate('/'));
    if (!result.ok) {
      setBusy(false);
      setProblem(result.error?.message ?? 'Something went wrong. Please try again.');
    }
  }

  return (
    <Page title="Your account" documentTitle="Account">
      {problem && <Alert variant="error">{problem}</Alert>}
      <h2>Your details</h2>
      <dl>
        <dt>Name</dt>
        <dd>
          {user.firstName} {user.lastName}
        </dd>
        <dt>Email address</dt>
        <dd>{user.email}</dd>
        <dt>Two-step verification</dt>
        <dd>{mfa?.enrolled ? 'On' : 'Off'}</dd>
      </dl>
      <p>
        <Link to="/account/security">Manage two-step verification</Link>
      </p>
      <h2>Sign out</h2>
      <div className="form-actions">
        <Button variant="secondary" busy={busy} onClick={handleLogout}>
          Log out
        </Button>
        <Button variant="secondary" busy={busy} onClick={handleLogoutAll}>
          Log out of all devices
        </Button>
      </div>
    </Page>
  );
}