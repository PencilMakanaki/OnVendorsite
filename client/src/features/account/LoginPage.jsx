import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import Page from '../../components/Page.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import Checkbox from '../../components/Checkbox.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import TextField from '../../components/TextField.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCountdown } from '../../hooks/useCountdown.js';
import { api as defaultApi } from '../../services/api.js';
import { emailProblem } from './form-validation.js';
import { formatWait, splitServerError, toSummary } from './form-helpers.js';
import { safeReturnPath } from './safe-path.js';

const FIELD_ORDER = ['email', 'password'];

export default function LoginPage({ api = defaultApi, afterLoginPath = '/account' }) {
  const { applySession } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [notVerified, setNotVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const countdown = useCountdown();

  function showProblems(found, message = '') {
    setErrors(found);
    setGeneral(message);
    setFocusSignal((n) => n + 1);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting || countdown.seconds > 0) return;
    setGeneral('');
    setNotVerified(false);

    const found = {};
    const emailMessage = emailProblem(email);
    if (emailMessage) found.email = emailMessage;
    if (!password) found.password = 'Enter your password';
    if (Object.keys(found).length > 0) {
      showProblems(found);
      return;
    }

    setErrors({});
    setSubmitting(true);
    const result = await api.post(
      '/auth/login',
      { email: email.trim(), password },
      { authenticated: false }
    );
    setSubmitting(false);

    if (result.ok) {
      applySession(result.data);
      if (result.data.mfa?.stage === 'pending') {
        navigate('/login/verify', { replace: true, state: { from } });
      } else {
        navigate(safeReturnPath(from, afterLoginPath), { replace: true });
      }
      return;
    }

    const { error } = result;
    if (error?.code === 'EMAIL_NOT_VERIFIED') {
      setNotVerified(true);
      showProblems({}, error.message);
      return;
    }

    // A wrong password can still come with a wait (the account is now locked).
    if (error?.retryAfterSeconds) countdown.start(error.retryAfterSeconds);

    if (error?.code === 'VALIDATION_FAILED') {
      const split = splitServerError(error, FIELD_ORDER);
      showProblems(split.fields, split.general);
      return;
    }
    showProblems({}, error?.retryAfterSeconds ? error.message : splitServerError(error, FIELD_ORDER).general);
  }

  const waiting = countdown.seconds > 0;

  return (
    <Page title="Log in">
      <ErrorSummary errors={toSummary(errors, FIELD_ORDER)} focusSignal={focusSignal} />
      {general && <Alert variant="error">{general}</Alert>}
      {notVerified && (
        <p>
          <Link to="/verify-email" state={{ email: email.trim() }}>
            Verify your email address
          </Link>
        </p>
      )}
      {waiting && <p>You can try again in {formatWait(countdown.seconds)}.</p>}
      <form noValidate onSubmit={handleSubmit}>
        <TextField
          id="email"
          label="Email address"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
        />
        <TextField
          id="password"
          label="Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />
        <Checkbox
          id="showPassword"
          label="Show password"
          checked={showPassword}
          onChange={(event) => setShowPassword(event.target.checked)}
        />
        <div className="form-actions">
          <Button type="submit" busy={submitting || waiting}>
            Log in
          </Button>
        </div>
        <p role="status" className="visually-hidden">
          {submitting ? 'Logging in…' : countdown.announcement}
        </p>
      </form>
      <p>
        <Link to="/forgot-password">Forgot your password?</Link>
      </p>
      <p>
        Do not have an account? <Link to="/register">Create one</Link>.
      </p>
    </Page>
  );
}