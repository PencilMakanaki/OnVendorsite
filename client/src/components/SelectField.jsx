// A native list, with the same label, hint and error pattern as TextField.
// "options" is a list of { value, label }. A saved value that is not in the list is still
// offered, so opening and saving a form can never change it silently. "unknownLabel" is how that value reads.
// "emptyLabel" is how the empty choice reads, or null for a list that always has an answer.
export default function SelectField({
  id,
  label,
  hint,
  error,
  options,
  value,
  unknownLabel = value,
  emptyLabel = 'Choose from the list',
  onChange,
  ...rest
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const known = value === '' || options.some((option) => option.value === value);

  return (
    <div className={error ? 'field field--error' : 'field'}>
      <label htmlFor={id} className="field__label">
        {label}
      </label>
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
      <select
        id={id}
        name={id}
        value={value}
        onChange={onChange}
        className="field__input"
        aria-required="true"
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        {...rest}
      >
        {emptyLabel !== null && <option value="">{emptyLabel}</option>}
        {!known && <option value={value}>{unknownLabel}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
