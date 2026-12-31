import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import Page from '../../components/Page.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import TextField from '../../components/TextField.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCountdown } from '../../hooks/useCountdown.js';
import { api as defaultApi } from '../../services/api.js';
import { formatWait, splitServerError, toSummary } from './form-helpers.js';
import { safeReturnPath } from './safe-path.js';

const FIELD_ORDER = ['code'];

export default function MfaStepPage({ api = defaultApi, afterLoginPath = '/account' }) {
  const { status, applySession, markSignedOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from;

  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const [endedSignal, setEndedSignal] = useState(0);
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

    const value = code.trim();
    if (useRecovery ? value.length === 0 : !/^\d{6}$/.test(value.replace(/\s/g, ''))) {
      showProblems({
        code: useRecovery
          ? 'Enter one of your recovery codes'
          : 'Enter the 6-digit code from your authenticator app',
      });
      return;
    }

    setErrors({});
    setSubmitting(true);
    const result = await api.post(
      useRecovery ? '/auth/mfa/recovery' : '/auth/mfa/verify',
      { code: useRecovery ? value : value.replace(/\s/g, '') }
    );
    setSubmitting(false);

    if (result.ok) {
      applySession(result.data);
      navigate(safeReturnPath(from, afterLoginPath), { replace: true });
      return;
    }

    const { error } = result;
    if (result.status === 401) {
      // The server has ended the half-open session (five wrong codes or ten
      // minutes). The provider is told in the same update that moves focus to the
      // new heading, so nothing sends the person back here (decision 78).
      markSignedOut();
      setEndedSignal((n) => n + 1);
      return;
    }
    if (error?.retryAfterSeconds) countdown.start(error.retryAfterSeconds);

    if (error?.code === 'INVALID_MFA_CODE') {
      showProblems({ code: error.message });
      return;
    }
    showProblems(
      {},
      error?.retryAfterSeconds ? error.message : splitServerError(error, FIELD_ORDER).general
    );
  }

  if (status === 'signedOut') {
    return (
      <Page title="Your login has ended" documentTitle="Login ended" focusSignal={endedSignal}>
        <Alert variant="error">
          Your login ended, either because the time ran out or because of too many wrong codes. Please
          log in again.
        </Alert>
        <p>
          <Link to="/login" state={{ from }}>
            Go to the login page
          </Link>
        </p>
      </Page>
    );
  }

  const waiting = countdown.seconds > 0;

  return (
    <Page title="Enter your verification code" documentTitle="Verification code">
      <ErrorSummary errors={toSummary(errors, FIELD_ORDER)} focusSignal={focusSignal} />
      {general && <Alert variant="error">{general}</Alert>}
      {waiting && <p>You can try again in {formatWait(countdown.seconds)}.</p>}
      <form noValidate onSubmit={handleSubmit}>
        <TextField
          key={useRecovery ? 'recovery' : 'code'}
          id="code"
          label={useRecovery ? 'Recovery code' : 'Verification code'}
          hint={
            useRecovery
              ? 'One of the recovery codes you saved when you turned on two-step verification. Each one works once.'
              : 'The 6-digit code from your authenticator app.'
          }
          inputMode={useRecovery ? undefined : 'numeric'}
          autoComplete="one-time-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          error={errors.code}
        />
        <div className="form-actions">
          <Button type="submit" busy={submitting || waiting}>
            Continue
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setUseRecovery((current) => !current);
              setCode('');
              setErrors({});
              setGeneral('');
            }}
          >
            {useRecovery ? 'Use my authenticator app instead' : 'Use a recovery code instead'}
          </Button>
        </div>
        <p role="status" className="visually-hidden">
          {submitting ? 'Checking your code…' : countdown.announcement}
        </p>
      </form>
    </Page>
  );
}