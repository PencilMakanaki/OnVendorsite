import { useEffect } from 'react';

// Asks the browser to warn before the page is closed or refreshed. The browser chooses the
// words. Links inside the portal are not covered (decision 148).
export function useUnsavedWarning(unsaved) {
  useEffect(() => {
    if (!unsaved) return undefined;
    const warn = (event) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);
}
