import { useState } from 'react';
import { Link } from 'react-router';
import Page from '../../components/Page.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import RecoveryCodes from '../../components/RecoveryCodes.jsx';
import TextField from '../../components/TextField.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCountdown } from '../../hooks/useCountdown.js';
import { api as defaultApi } from '../../services/api.js';
import PasswordCodeForm from './PasswordCodeForm.jsx';
import { formatWait, toSummary } from './form-helpers.js';

const FALLBACK_MESSAGE = 'Something went wrong. Please try again.';

export default function SecurityPage({ api = defaultApi }) {
  const { mfa, reloadSession } = useAuth();
  const enrolled = Boolean(mfa?.enrolled);

  const [step, setStep] = useState('idle'); // idle, setup or recovery
  const [setup, setSetup] = useState(null);
  const [recovery, setRecovery] = useState({ codes: [], reason: '' });
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const [pageFocus, setPageFocus] = useState(0);
  const countdown = useCountdown();

  async function startSetup() {
    if (busy) return;
    setBusy(true);
    setGeneral('');
    setNotice('');
    const result = await api.post('/auth/mfa/setup', {});
    setBusy(false);

    if (result.ok) {
      setSetup(result.data);
      setCode('');
      setErrors({});
      setStep('setup');
      setPageFocus((n) => n + 1);
      return;
    }
    if (result.error?.code === 'MFA_ALREADY_ENABLED') await reloadSession();
    setGeneral(result.error?.message ?? FALLBACK_MESSAGE);
  }

  async function turnOn(event) {
    event.preventDefault();
    if (busy || countdown.seconds > 0) return;
    setGeneral('');

    const value = code.replace(/\s/g, '');
    if (!/^\d{6}$/.test(value)) {
      setErrors({ code: 'Enter the 6-digit code from your authenticator app' });
      setFocusSignal((n) => n + 1);
      return;
    }

    setErrors({});
    setBusy(true);
    const result = await api.post('/auth/mfa/enable', { code: value });
    setBusy(false);

    if (result.ok) {
      // The key is discarded now, and the recovery codes are held in memory only.
      setRecovery({ codes: result.data.recoveryCodes, reason: 'enabled' });
      setSetup(null);
      setCode('');
      setStep('recovery');
      setPageFocus((n) => n + 1);
      return;
    }

    const { error } = result;
    if (error?.retryAfterSeconds) countdown.start(error.retryAfterSeconds);
    if (error?.code === 'INVALID_MFA_CODE') {
      setErrors({ code: error.message });
      setFocusSignal((n) => n + 1);
      return;
    }
    if (error?.code === 'MFA_SETUP_REQUIRED') {
      setSetup(null);
      setStep('idle');
    }
    setGeneral(error?.message ?? FALLBACK_MESSAGE);
  }

  function cancelSetup() {
    setSetup(null);
    setCode('');
    setErrors({});
    setGeneral('');
    setStep('idle');
    setPageFocus((n) => n + 1);
  }

  async function finishRecovery() {
    const { reason } = recovery;
    await reloadSession();
    setRecovery({ codes: [], reason: '' });
    setStep('idle');
    setNotice(
      reason === 'enabled'
        ? 'Two-step verification is on. Your other devices were logged out.'
        : 'Your new recovery codes are saved. The old ones no longer work.'
    );
    setPageFocus((n) => n + 1);
  }

  async function getNewCodes({ password, code: current }) {
    const result = await api.post('/auth/mfa/regenerate-recovery-codes', {
      password,
      code: current,
    });
    if (result.ok) {
      setRecovery({ codes: result.data.recoveryCodes, reason: 'regenerated' });
      setStep('recovery');
      setPageFocus((n) => n + 1);
    }
    return result;
  }

  async function turnOff({ password, code: current }) {
    const result = await api.post('/auth/mfa/disable', { password, code: current });
    if (result.ok) {
      await reloadSession();
      setNotice('Two-step verification is off. Your other devices were logged out.');
      setPageFocus((n) => n + 1);
    }
    return result;
  }

  const waiting = countdown.seconds > 0;
  let body;

  if (step === 'recovery') {
    body = (
      <>
        <h2>Save your recovery codes</h2>
        <RecoveryCodes
          codes={recovery.codes}
          intro={
            recovery.reason === 'enabled'
              ? 'Two-step verification is now on.'
              : 'Your new recovery codes are ready. The old ones no longer work.'
          }
          continueLabel="I have saved them, continue"
          onDone={finishRecovery}
        />
      </>
    );
  } else if (step === 'setup' && setup) {
    body = (
      <>
        <h2>Add this account to your authenticator app</h2>
        <ol>
          <li>
            Open your authenticator app, for example Google Authenticator or Microsoft
            Authenticator.
          </li>
          <li>Choose to add an account by entering a setup key.</li>
          <li>Type in the setup key below, and choose the time-based option.</li>
        </ol>
        <p>Your setup key:</p>
        <p className="secret-key">
          <code>{setup.secretDisplay}</code>
        </p>
        <p>
          <a href={setup.otpauthUri}>Open the setup link in an authenticator app on this device</a>
        </p>
        <ErrorSummary errors={toSummary(errors, ['code'])} focusSignal={focusSignal} />
        <form noValidate onSubmit={turnOn}>
          <TextField
            id="code"
            label="Verification code"
            inputMode="numeric"
            autoComplete="one-time-code"
            hint="The 6-digit code your app now shows for OnVendorsite."
            value={code}
            onChange={(event) => setCode(event.target.value)}
            error={errors.code}
          />
          <div className="form-actions">
            <Button type="submit" busy={busy || waiting}>
              Turn on two-step verification
            </Button>
            <Button variant="secondary" onClick={cancelSetup}>
              Cancel
            </Button>
          </div>
        </form>
      </>
    );
  } else if (enrolled) {
    body = (
      <>
        <h2>Two-step verification is on</h2>
        <p>
          When you log in, we ask for a code from your authenticator app after your password.
        </p>
        <PasswordCodeForm
          idPrefix="regen"
          title="Get new recovery codes"
          description="Your old recovery codes stop working as soon as you get new ones."
          submitLabel="Get new recovery codes"
          onSubmit={getNewCodes}
        />
        <PasswordCodeForm
          idPrefix="disable"
          title="Turn off two-step verification"
          description="This logs you out of all your other devices. Your account will be protected by your password alone."
          submitLabel="Turn off"
          onSubmit={turnOff}
        />
      </>
    );
  } else {
    body = (
      <>
        <h2>Two-step verification is off</h2>
        <p>
          Two-step verification protects your account with a code from an authenticator app, as
          well as your password.
        </p>
        <p>
          Turning it on logs you out of every other device. You stay logged in here. You will be
          shown recovery codes to keep safe.
        </p>
        <div className="form-actions">
          <Button busy={busy} onClick={startSetup}>
            Set up two-step verification
          </Button>
        </div>
      </>
    );
  }

  return (
    <Page title="Two-step verification" focusSignal={pageFocus}>
      {notice && <Alert variant="success">{notice}</Alert>}
      {general && <Alert variant="error">{general}</Alert>}
      {waiting && step === 'setup' && <p>You can try again in {formatWait(countdown.seconds)}.</p>}
      {body}
      <p role="status" className="visually-hidden">
        {busy ? 'Working…' : countdown.announcement}
      </p>
      <p>
        <Link to="/account">Back to your account</Link>
      </p>
    </Page>
  );
}