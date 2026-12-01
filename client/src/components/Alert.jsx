const LABELS = { error: 'Error', success: 'Success', info: 'Note' };

// Colour is never the only signal: every alert starts with a text label.
// Errors are announced at once, other messages politely.
export default function Alert({ variant = 'info', children }) {
  return (
    <div className={`alert alert--${variant}`} role={variant === 'error' ? 'alert' : 'status'}>
      <p>
        <strong className="alert__label">{LABELS[variant]}:</strong> {children}
      </p>
    </div>
  );
}