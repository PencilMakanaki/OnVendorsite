import { useState } from 'react';
import Alert from './Alert.jsx';
import Button from './Button.jsx';
import Checkbox from './Checkbox.jsx';

// The codes exist only in memory and are shown once (decision 88).
export default function RecoveryCodes({ codes, intro, continueLabel = 'Continue', onDone }) {
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [copyMessage, setCopyMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setCopyMessage('Copied to the clipboard. Paste it somewhere safe.');
    } catch {
      setCopyMessage('Could not copy automatically. Select the codes and copy them yourself.');
    }
  }

  async function handleContinue() {
    if (busy) return;
    if (!saved) {
      setError('Tick the box to confirm you have saved your recovery codes');
      document.getElementById('saved-codes')?.focus();
      return;
    }
    setError('');
    setBusy(true);
    await onDone();
    setBusy(false);
  }

  return (
    <>
      <Alert variant="info">{intro}</Alert>
      <p>
        Keep these codes somewhere safe, such as a password manager. Each code works once, and you
        can use one if you lose your phone. They are shown only now: we cannot show them again.
      </p>
      <ul className="recovery-list" role="list" aria-label="Recovery codes">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="form-actions">
        <Button variant="secondary" onClick={handleCopy}>
          Copy codes
        </Button>
      </div>
      <p role="status">{copyMessage}</p>
      <Checkbox
        id="saved-codes"
        label="I have saved my recovery codes"
        checked={saved}
        onChange={(event) => setSaved(event.target.checked)}
        error={error}
      />
      <div className="form-actions">
        <Button busy={busy} onClick={handleContinue}>
          {continueLabel}
        </Button>
      </div>
    </>
  );
}