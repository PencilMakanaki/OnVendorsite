// A busy button stays focusable and says it is disabled, but ignores clicks.
// A native "disabled" button drops out of the Tab order, which can strand
// keyboard and screen reader users in the middle of a form (decision 67).
export default function Button({
  children,
  variant = 'primary',
  type = 'button',
  busy = false,
  onClick,
  ...rest
}) {
  function handleClick(event) {
    if (busy) {
      // Also stops a busy submit button from sending the form again.
      event.preventDefault();
      return;
    }
    onClick?.(event);
  }

  return (
    <button
      type={type}
      className={`btn btn--${variant}`}
      aria-disabled={busy ? 'true' : undefined}
      onClick={handleClick}
      {...rest}
    >
      {children}
    </button>
  );
}