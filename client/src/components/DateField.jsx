const PARTS = [
  { part: 'day', label: 'Day', suffix: '', maxLength: 2 },
  { part: 'month', label: 'Month', suffix: '-month', maxLength: 2 },
  { part: 'year', label: 'Year', suffix: '-year', maxLength: 4 },
];

// Three boxes, because a browser reports a half-typed date in a single date box as empty
// (decision 148). "value" is { day, month, year }, all text. The day box has the id of the
// whole field, so the error summary can link to it.
export default function DateField({ id, label, hint, error, value, onChange, required = true }) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <fieldset
      className={error ? 'field date-field field--error' : 'field date-field'}
      aria-describedby={describedBy}
    >
      <legend className="field__label">{label}</legend>
      {hint && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field__error">
          <span className="visually-hidden">Error:</span> {error}
        </p>
      )}
      <div className="date-field__parts">
        {PARTS.map(({ part, label: partLabel, suffix, maxLength }) => (
          <div key={part}>
            <label htmlFor={`${id}${suffix}`} className="field__label">
              {partLabel}
            </label>
            <input
              id={`${id}${suffix}`}
              name={`${id}${suffix}`}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={maxLength}
              value={value[part]}
              onChange={(event) => onChange({ ...value, [part]: event.target.value })}
              className={`field__input date-field__input--${part}`}
              aria-required={required ? 'true' : undefined}
              aria-invalid={error ? 'true' : undefined}
            />
          </div>
        ))}
      </div>
    </fieldset>
  );
}
