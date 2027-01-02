import { useEffect, useRef, useState } from 'react';
import Button from '../../components/Button.jsx';

// A button that asks before it acts. Focus goes to the question, and back to the button when the
// answer is no. After a yes, the page that uses it moves focus.
export default function AskFirst({ label, question, yes, no, busy, onYes }) {
  const [asking, setAsking] = useState(false);
  const questionRef = useRef(null);
  const closedRef = useRef(null);
  const answeredNo = useRef(false);

  useEffect(() => {
    if (asking) questionRef.current?.focus();
    else if (answeredNo.current) closedRef.current?.querySelector('button')?.focus();
    answeredNo.current = false;
  }, [asking]);

  if (!asking) {
    return (
      <div ref={closedRef} className="form-actions">
        <Button variant="secondary" busy={busy} onClick={() => setAsking(true)}>
          {label}
        </Button>
      </div>
    );
  }
  return (
    <>
      <p ref={questionRef} tabIndex={-1}>
        {question}
      </p>
      <div className="form-actions">
        <Button busy={busy} onClick={onYes}>
          {yes}
        </Button>
        <Button
          variant="secondary"
          busy={busy}
          onClick={() => {
            answeredNo.current = true;
            setAsking(false);
          }}
        >
          {no}
        </Button>
      </div>
    </>
  );
}
