import { useEffect, useState } from 'react';

const PAUSE_MS = 1000;

// A box for longer text with a limit. Typing past the limit is allowed and explained, because
// cutting off pasted text without a word would lose it. The count is always on the page, but it
// is announced only near the limit, and only after a pause in typing (decision 155).
export default function TextAreaField({
  id,
  label,
  hint,
  error,
  optional = false,
  name,
  value,
  onChange,
  limit,
  rows = 4,
}) {
  const [announcement, setAnnouncement] = useState('');
  const [typed, setTyped] = useState(false);
  const left = limit - value.length;
  const near = left <= limit / 10;
  const message = left >= 0 ? `${left} characters left.` : `${-left} characters too many.`;

  useEffect(() => {
    if (!typed) return undefined;
    const timer = setTimeout(() => setAnnouncement(near ? message : ''), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed, near, message]);

  const hintId = `${id}-hint`;
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className={error ? 'field field--error' : 'field'}>
      <label htmlFor={id} className="field__label">
        {label}
        {optional && <span className="field__optional"> (optional)</span>}
      </label>
      <p id={hintId} className="field__hint">
        {hint} Up to {limit.toLocaleString('en')} characters.
      </p>
      {error && (
        <p id={errorId} className="field__error">
          <span className="visually-hidden">Error:</span> {error}
        </p>
      )}
      <textarea
        id={id}
        name={name ?? id}
        rows={rows}
        value={value}
        onChange={(event) => {
          setTyped(true);
          onChange(event);
        }}
        className="field__input field__input--multiline"
        aria-required={optional ? undefined : 'true'}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(' ')}
      />
      <p className={left < 0 ? 'field__count field__count--over' : 'field__count'}>
        {value.length.toLocaleString('en')} of {limit.toLocaleString('en')} characters used
      </p>
      <p role="status" className="visually-hidden">
        {announcement}
      </p>
    </div>
  );
}
