import { useCallback, useEffect, useState } from 'react';

// Loads the vendor's own application. "failure" is null, or a number that changes with each
// failure so a repeated one can be announced again. "recovered" goes up when a retry works,
// so a screen can move focus away from the "Try again" button that has just gone.
export function useApplication(api) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({
    loading: true,
    failure: null,
    recovered: 0,
    application: null,
  });

  useEffect(() => {
    let cancelled = false;

    api.get('/vendor/application').then((result) => {
      if (cancelled) return;
      setState((current) =>
        result.ok
          ? {
              loading: false,
              failure: null,
              recovered: current.recovered + (attempt > 0 ? 1 : 0),
              application: result.data.application,
            }
          : { ...current, loading: false, failure: attempt }
      );
    });

    return () => {
      cancelled = true;
    };
  }, [api, attempt]);

  const reload = useCallback(() => {
    setState((current) => ({ ...current, loading: true }));
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, reload };
}
