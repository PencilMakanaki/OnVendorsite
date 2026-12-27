import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import Page from '../../components/Page.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import TextField from '../../components/TextField.jsx';
import { api as defaultApi } from '../../services/api.js';
import { VERIFY_FIELD_ORDER, emailProblem, validateVerification } from './form-validation.js';
import { formatWait, splitServerError, toSummary } from './form-helpers.js';

const RESEND_WAIT_SECONDS = 60;
const REGISTERED_NOTICE = 'If this email can be registered, we have sent a verification code to it.';
const RESENT_NOTICE =
  'If this email belongs to an account waiting for verification, we have sent a new code to it.';

export default function VerifyEmailPage({ api = defaultApi }) {
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email ?? '');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [notice, setNotice] = useState(location.state?.justRegistered ? REGISTERED_NOTICE : '');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const [verified, setVerified] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const [pageFocus, setPageFocus] = useState(0);

  // Counts down once a second. The spoken announcement changes only a few times,
  // not every second (decision 73).
  useEffect(() => {
    if (seconds <= 0) return undefined;
    const timer = setTimeout(() => {
      const next = seconds - 1;
      setSeconds(next);
      if (next === 0) setAnnouncement('You can now ask for a new code.');
      else if (next === 30 || next === 10) {
        setAnnouncement(`You can ask for a new code in ${next} seconds.`);
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  function startWait(length) {
    setSeconds(length);
    setAnnouncement(`You can ask for a new code in ${formatWait(length)}.`);
  }

  function showErrors(found) {
    setErrors(found);
    setFocusSignal((n) => n + 1);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setGeneral('');
    setNotice('');

    const found = validateVerification({ email, code });
    if (Object.keys(found).length > 0) {
      showErrors(found);
      return;
    }

    setErrors({});
    setSubmitting(true);
    const result = await api.post(
      '/auth/verify-email',
      { email: email.trim(), code: code.replace(/\s/g, '') },
      { authenticated: false }
    );
    setSubmitting(false);

    if (result.ok) {
      setVerified(true);
      setPageFocus((n) => n + 1);
      return;
    }
    if (result.error?.code === 'INVALID_OR_EXPIRED_CODE') {
      showErrors({ code: result.error.message });
      return;
    }
    const { fields, general: message } = splitServerError(result.error, VERIFY_FIELD_ORDER);
    setGeneral(message);
    showErrors(fields);
  }

  async function handleResend() {
    if (resending || seconds > 0) return;
    setGeneral('');

    const problem = emailProblem(email);
    if (problem) {
      setNotice('');
      showErrors({ email: problem });
      return;
    }

    setErrors({});
    setResending(true);
    const result = await api.post(
      '/auth/resend-verification',
      { email: email.trim() },
      { authenticated: false }
    );
    setResending(false);

    if (result.ok) {
      setNotice(RESENT_NOTICE);
      startWait(RESEND_WAIT_SECONDS);
      return;
    }

    setNotice('');
    if (result.status === 429 && result.error?.retryAfterSeconds) {
      startWait(result.error.retryAfterSeconds);
    }
    const { fields, general: message } = splitServerError(result.error, VERIFY_FIELD_ORDER);
    setGeneral(message);
    showErrors(fields);
  }

  const title = verified ? 'Email verified' : 'Verify your email';

  return (
    <Page title={title} focusSignal={pageFocus}>
      {verified ? (
        <>
          <Alert variant="success">Your email address is verified and your account is active.</Alert>
          <p>
            <Link to="/login">Log in</Link>
          </p>
        </>
      ) : (
        <>
          <ErrorSummary errors={toSummary(errors, VERIFY_FIELD_ORDER)} focusSignal={focusSignal} />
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
              label="Verification code"
              inputMode="numeric"
              autoComplete="one-time-code"
              hint="The 6-digit code we sent to your email. It expires in 15 minutes."
              value={code}
              onChange={(event) => setCode(event.target.value)}
              error={errors.code}
            />
            <div className="form-actions">
              <Button type="submit" busy={submitting}>
                Verify email
              </Button>
              <Button variant="secondary" busy={resending || seconds > 0} onClick={handleResend}>
                Send a new code
              </Button>
            </div>
            {seconds > 0 && <p>You can ask for another code in {formatWait(seconds)}.</p>}
            <p role="status" className="visually-hidden">
              {announcement}
            </p>
          </form>
        </>
      )}
    </Page>
  );
}