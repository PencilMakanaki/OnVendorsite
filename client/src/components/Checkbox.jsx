// The label can hold links, for example "I accept the Terms". The id is required
// and must be unique on the page.
export default function Checkbox({ id, label, error, checked, onChange, name, ...rest }) {
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className={error ? 'checkbox checkbox--error' : 'checkbox'}>
      {error && (
        <p id={errorId} className="field__error">
          <span className="visually-hidden">Error:</span> {error}
        </p>
      )}
      <div className="checkbox__row">
        <input
          id={id}
          name={name ?? id}
          type="checkbox"
          checked={checked}
          onChange={onChange}
          className="checkbox__input"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={errorId}
          {...rest}
        />
        <label htmlFor={id} className="checkbox__label">
          {label}
        </label>
      </div>
    </div>
  );
}