import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

// "default" is the key of the very first location, so focus is left alone on first
// load and moved to the heading after the person navigates (decision 67).
export default function Page({ title, documentTitle = title, children }) {
  const location = useLocation();
  const headingRef = useRef(null);

  useEffect(() => {
    document.title = `${documentTitle} | OnVendorsite`;
  }, [documentTitle]);

  useEffect(() => {
    if (location.key !== 'default') headingRef.current?.focus();
  }, [location.key]);

  return (
    <div className="page">
      <h1 ref={headingRef} tabIndex={-1}>
        {title}
      </h1>
      {children}
    </div>
  );
}