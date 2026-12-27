import { useState } from 'react';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import Checkbox from '../../components/Checkbox.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import TextField from '../../components/TextField.jsx';
import { useCountdown } from '../../hooks/useCountdown.js';
import { formatWait, toSummary } from './form-helpers.js';

// Used for turning two-step verification off and for new recovery codes: both need
// the password and a current code (decision 90). "onSubmit" gets { password, code }
// and returns the API result. The parent decides what happens on success.
export default function PasswordCodeForm({
  idPrefix,
  title,
  description,
  submitLabel,
  onSubmit,
}) {
  const passwordId = `${idPrefix}-password`;
  const codeId = `${idPrefix}-code`;
  const titleId = `${idPrefix}-title`;

  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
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

    const cleaned = code.replace(/\s/g, '');
    const found = {};
    if (!password) found[passwordId] = 'Enter your password';
    if (!/^\d{6}$/.test(cleaned)) found[codeId] = 'Enter the 6-digit code from your authenticator app';
    if (Object.keys(found).length > 0) {
      showProblems(found);
      return;
    }

    setErrors({});
    setSubmitting(true);
    const result = await onSubmit({ password, code: cleaned });
    setSubmitting(false);

    if (result.ok) {
      setPassword('');
      setCode('');
      return;
    }
    const { error } = result;
    if (error?.retryAfterSeconds) countdown.start(error.retryAfterSeconds);
    showProblems({}, error?.message ?? 'Something went wrong. Please try again.');
  }

  const waiting = countdown.seconds > 0;

  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId}>{title}</h2>
      <p>{description}</p>
      <ErrorSummary errors={toSummary(errors, [passwordId, codeId])} focusSignal={focusSignal} />
      {general && <Alert variant="error">{general}</Alert>}
      {waiting && <p>You can try again in {formatWait(countdown.seconds)}.</p>}
      <form noValidate onSubmit={handleSubmit}>
        <TextField
          id={passwordId}
          label="Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors[passwordId]}
        />
        <TextField
          id={codeId}
          label="Verification code"
          inputMode="numeric"
          autoComplete="one-time-code"
          hint="The 6-digit code from your authenticator app. If you have just used a code, wait for the next one."
          value={code}
          onChange={(event) => setCode(event.target.value)}
          error={errors[codeId]}
        />
        <Checkbox
          id={`${idPrefix}-show`}
          label="Show password"
          checked={showPassword}
          onChange={(event) => setShowPassword(event.target.checked)}
        />
        <div className="form-actions">
          <Button type="submit" busy={submitting || waiting}>
            {submitLabel}
          </Button>
        </div>
        <p role="status" className="visually-hidden">
          {submitting ? 'Checking…' : countdown.announcement}
        </p>
      </form>
    </section>
  );
}