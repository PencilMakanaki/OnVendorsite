import { useEffect, useRef, useState } from 'react';
import Button from '../../components/Button.jsx';
import UploadedFile from './UploadedFile.jsx';
import { MAX_FILE_BYTES, acceptFor, formatNames, formatSize } from './documents.js';

function countText({ max }) {
  return max === 1 ? '1 file' : `1 to ${max} files`;
}

// One kind of document. "outcome" is what happened last here: { count, error, note, focus },
// where "count" goes up each time so the same outcome twice still moves focus.
export default function DocumentKind({ rule, files, busy, progress, outcome, onUpload, onRemove }) {
  const [file, setFile] = useState(null);
  const headingRef = useRef(null);
  const inputRef = useRef(null);

  const { kind, label, max } = rule;
  const full = max > 1 && files.length >= max;
  const replaces = max === 1 && files.length === 1;
  const errorId = outcome.error ? `${kind}-error` : undefined;

  // After an error focus goes to the file box, which reads the error out. When the box or the
  // pressed button has gone, it goes to the heading of this document instead.
  useEffect(() => {
    if (outcome.focus === 'input') (inputRef.current ?? headingRef.current)?.focus();
    if (outcome.focus === 'heading') headingRef.current?.focus();
    // Only a new outcome should move focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcome.count]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    if (await onUpload(file)) setFile(null);
  }

  return (
    <section className="document-kind" aria-labelledby={`${kind}-heading`}>
      <h2 id={`${kind}-heading`} ref={headingRef} tabIndex={-1}>
        {label}
      </h2>
      {files.length === 0 && <p>Nothing uploaded yet.</p>}
      {files.length > 0 && (
        <ul className="file-list">
          {files.map((stored, index) => (
            <UploadedFile
              key={stored.id}
              file={stored}
              name={`File ${index + 1}`}
              kindLabel={label}
              busy={busy}
              onRemove={() => onRemove(stored)}
            />
          ))}
        </ul>
      )}
      {/* Always present, so screen readers announce what changes inside it. */}
      <div role="status">{(progress || outcome.note) && <p>{progress || outcome.note}</p>}</div>
      {outcome.error && (
        <p id={errorId} role={outcome.focus === 'input' && !full ? undefined : 'alert'} className="field__error">
          <span className="visually-hidden">Error:</span> {outcome.error}
        </p>
      )}
      {full ? (
        <p>This is the most files allowed here. To change one, remove it and upload another.</p>
      ) : (
        <form noValidate onSubmit={handleSubmit}>
          <div className={outcome.error ? 'field field--error' : 'field'}>
            <label htmlFor={kind} className="field__label">
              {replaces ? `Choose a new file to replace this one: ${label}` : `Choose a file: ${label}`}
            </label>
            <p id={`${kind}-hint`} className="field__hint">
              {formatNames(rule)}, up to {formatSize(MAX_FILE_BYTES)}. {countText(rule)}.
            </p>
            <input
              // A new key after each success empties the box.
              key={outcome.uploads}
              ref={inputRef}
              id={kind}
              type="file"
              className="field__input"
              accept={acceptFor(rule)}
              disabled={busy}
              onChange={(event) => setFile(event.target.files[0] ?? null)}
              aria-invalid={outcome.error ? 'true' : undefined}
              aria-describedby={[`${kind}-hint`, errorId].filter(Boolean).join(' ')}
            />
          </div>
          <Button type="submit" busy={busy}>
            {replaces ? 'Replace' : 'Upload'} <span className="visually-hidden">{label}</span>
          </Button>
        </form>
      )}
    </section>
  );
}
