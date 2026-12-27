import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import Page from '../../components/Page.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import Checkbox from '../../components/Checkbox.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import TextField from '../../components/TextField.jsx';
import { useCountdown } from '../../hooks/useCountdown.js';
import { api as defaultApi } from '../../services/api.js';
import { emailProblem } from './form-validation.js';
import { RESET_FIELD_ORDER, validateReset } from './reset-validation.js';
import { formatWait, splitServerError, toSummary } from './form-helpers.js';

const RESEND_WAIT_SECONDS = 60;
const REQUESTED_NOTICE =
  'If this email belongs to an account, we have sent a password reset code to it.';
const RESENT_NOTICE =
  'If this email belongs to an account, we have sent a new password reset code to it.';

export default function ResetPasswordPage({ api = defaultApi }) {
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [notice, setNotice] = useState(location.state?.justRequested ? REQUESTED_NOTICE : '');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [done, setDone] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const [pageFocus, setPageFocus] = useState(0);
  const countdown = useCountdown();

  function showProblems(found, message = '') {
    setErrors(found);
    setGeneral(message);
    setFocusSignal((n) => n + 1);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setNotice('');

    const found = validateReset({ email, code, password, passwordConfirmation });
    if (Object.keys(found).length > 0) {
      showProblems(found);
      return;
    }

    setErrors({});
    setGeneral('');
    setSubmitting(true);
    const result = await api.post(
      '/auth/reset-password',
      {
        email: email.trim(),
        code: code.replace(/\s/g, ''),
        password,
        passwordConfirmation,
      },
      { authenticated: false }
    );
    setSubmitting(false);

    if (result.ok) {
      setDone(true);
      setPageFocus((n) => n + 1);
      return;
    }
    if (result.error?.code === 'INVALID_OR_EXPIRED_CODE') {
      showProblems({ code: result.error.message });
      return;
    }
    const split = splitServerError(result.error, RESET_FIELD_ORDER);
    showProblems(split.fields, split.general);
  }

  async function handleResend() {
    if (resending || countdown.seconds > 0) return;
    setGeneral('');

    const problem = emailProblem(email);
    if (problem) {
      setNotice('');
      showProblems({ email: problem });
      return;
    }

    setErrors({});
    setResending(true);
    const result = await api.post(
      '/auth/forgot-password',
      { email: email.trim() },
      { authenticated: false }
    );
    setResending(false);

    if (result.ok) {
      setNotice(RESENT_NOTICE);
      countdown.start(RESEND_WAIT_SECONDS);
      return;
    }

    setNotice('');
    const { error } = result;
    if (error?.retryAfterSeconds) countdown.start(error.retryAfterSeconds);
    const split = splitServerError(error, RESET_FIELD_ORDER);
    showProblems(split.fields, error?.retryAfterSeconds ? error.message : split.general);
  }

  if (done) {
    return (
      <Page title="Password changed" focusSignal={pageFocus}>
        <Alert variant="success">
          Your password has been changed. You have been logged out on all your devices.
        </Alert>
        <p>
          <Link to="/login">Log in</Link>
        </p>
      </Page>
    );
  }

  const waiting = countdown.seconds > 0;
  const passwordType = showPassword ? 'text' : 'password';

  return (
    <Page title="Reset your password" focusSignal={pageFocus}>
      <ErrorSummary errors={toSummary(errors, RESET_FIELD_ORDER)} focusSignal={focusSignal} />
      {general && <Alert variant="error">{general}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}
      <form noValidate onSubmit={handleSubmit}>
        <TextField
          id="email"
          label="Email address"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
        />
        <TextField
          id="code"
          label="Reset code"
          inputMode="numeric"
          autoComplete="one-time-code"
          hint="The 8-digit code we sent to your email. It expires in 15 minutes."
          value={code}
          onChange={(event) => setCode(event.target.value)}
          error={errors.code}
        />
        <TextField
          id="password"
          label="New password"
          type={passwordType}
          autoComplete="new-password"
          hint="At least 10 characters. A short phrase works well."
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />
        <TextField
          id="passwordConfirmation"
          label="Confirm new password"
          type={passwordType}
          autoComplete="new-password"
          value={passwordConfirmation}
          onChange={(event) => setPasswordConfirmation(event.target.value)}
          error={errors.passwordConfirmation}
        />
        <Checkbox
          id="showPassword"
          label="Show passwords"
          checked={showPassword}
          onChange={(event) => setShowPassword(event.target.checked)}
        />
        <div className="form-actions">
          <Button type="submit" busy={submitting}>
            Change password
          </Button>
          <Button variant="secondary" busy={resending || waiting} onClick={handleResend}>
            Send a new code
          </Button>
        </div>
        {waiting && <p>You can ask for another code in {formatWait(countdown.seconds)}.</p>}
        <p role="status" className="visually-hidden">
          {submitting ? 'Changing your password…' : countdown.announcement}
        </p>
      </form>
    </Page>
  );
}