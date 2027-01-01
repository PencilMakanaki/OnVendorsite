import { useCallback, useEffect, useState } from 'react';

// Loads what a page cannot work without. "load" gets the api, answers like an api call, and must
// be the same function on every render. "failure" is null, or a number that changes with each
// failure so a repeated one can be announced again. "recovered" goes up when a retry works, so a
// screen can move focus away from the "Try again" button that has just gone.
export function useLoad(api, load) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ loading: true, failure: null, recovered: 0, data: null });

  useEffect(() => {
    let cancelled = false;

    load(api).then((result) => {
      if (cancelled) return;
      setState((current) =>
        result.ok
          ? {
              loading: false,
              failure: null,
              recovered: current.recovered + (attempt > 0 ? 1 : 0),
              data: result.data,
            }
          : { ...current, loading: false, failure: attempt }
      );
    });

    return () => {
      cancelled = true;
    };
  }, [api, attempt, load]);

  const reload = useCallback(() => {
    setState((current) => ({ ...current, loading: true }));
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, reload };
}
