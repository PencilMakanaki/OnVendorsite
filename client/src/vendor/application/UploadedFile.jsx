import { useEffect, useRef, useState } from 'react';
import Button from '../../components/Button.jsx';
import { formatSize, formatTime } from './documents.js';

// One stored file. Removing asks first, and focus follows the question and the answer.
export default function UploadedFile({ file, name, kindLabel, busy, onRemove }) {
  const [asking, setAsking] = useState(false);
  const questionRef = useRef(null);
  const removeRef = useRef(null);
  const wasAsking = useRef(false);

  useEffect(() => {
    if (asking) questionRef.current?.focus();
    else if (wasAsking.current) removeRef.current?.querySelector('button')?.focus();
    wasAsking.current = asking;
  }, [asking]);

  const which = (
    <span className="visually-hidden">
      {name}, {kindLabel}
    </span>
  );

  return (
    <li>
      <p>
        {name}: {file.format.toUpperCase()}, {formatSize(file.size)}, uploaded {formatTime(file.uploadedAt)}
      </p>
      {asking ? (
        <>
          <p ref={questionRef} tabIndex={-1}>
            Remove this file? {which}
          </p>
          <div className="form-actions">
            <Button busy={busy} onClick={onRemove}>
              Remove {which}
            </Button>
            <Button variant="secondary" busy={busy} onClick={() => setAsking(false)}>
              Keep {which}
            </Button>
          </div>
        </>
      ) : (
        <div ref={removeRef}>
          <Button variant="secondary" busy={busy} onClick={() => setAsking(true)}>
            Remove… {which}
          </Button>
        </div>
      )}
    </li>
  );
}
