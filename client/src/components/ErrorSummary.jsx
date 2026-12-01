import { useEffect, useRef } from 'react';

// "errors" is a list of { id, message }, where id is the id of the field.
// "focusSignal" is a number the form raises each time the person presses submit,
// so the summary takes focus only then, and never on first load (decision 67).
export default function ErrorSummary({ errors, focusSignal = 0, title = 'There is a problem' }) {
  const ref = useRef(null);

  useEffect(() => {
    if (focusSignal > 0 && ref.current) ref.current.focus();
    // Only a new submit attempt should move focus, not every change to the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSignal]);

  if (errors.length === 0) return null;

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      aria-labelledby="error-summary-title"
      className="error-summary"
    >
      <h2 id="error-summary-title" className="error-summary__title">
        {title}
      </h2>
      <ul className="error-summary__list">
        {errors.map(({ id, message }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(id)?.focus();
              }}
            >
              {message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}