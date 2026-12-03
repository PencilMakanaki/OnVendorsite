import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

// "default" is the key of the very first location, so focus is left alone on first
// load and moved to the heading after the person navigates (decision 67).
// A screen can also raise focusSignal to move focus to the heading, for example
// after a form is replaced by a success message in the same address.
export default function Page({ title, documentTitle = title, focusSignal = 0, children }) {
  const location = useLocation();
  const headingRef = useRef(null);

  useEffect(() => {
    document.title = `${documentTitle} | OnVendorsite`;
  }, [documentTitle]);

  useEffect(() => {
    if (location.key !== 'default') headingRef.current?.focus();
  }, [location.key]);

  useEffect(() => {
    if (focusSignal > 0) headingRef.current?.focus();
  }, [focusSignal]);

  return (
    <div className="page">
      <h1 ref={headingRef} tabIndex={-1}>
        {title}
      </h1>
      {children}
    </div>
  );
}