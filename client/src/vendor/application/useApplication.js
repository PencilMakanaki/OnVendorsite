import { useCallback, useEffect, useState } from 'react';

const nothingMore = async () => ({ ok: true, data: null });

// Loads the vendor's own application. "failure" is null, or a number that changes with each
// failure so a repeated one can be announced again. "recovered" goes up when a retry works,
// so a screen can move focus away from the "Try again" button that has just gone.
// "loadExtra" gets anything else the page cannot work without. Both must load, or neither
// counts. It must be the same function on every render.
export function useApplication(api, loadExtra = nothingMore) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({
    loading: true,
    failure: null,
    recovered: 0,
    application: null,
    extra: null,
  });

  useEffect(() => {
    let cancelled = false;

    Promise.all([api.get('/vendor/application'), loadExtra(api)]).then(([result, extra]) => {
      if (cancelled) return;
      setState((current) =>
        result.ok && extra.ok
          ? {
              loading: false,
              failure: null,
              recovered: current.recovered + (attempt > 0 ? 1 : 0),
              application: result.data.application,
              extra: extra.data,
            }
          : { ...current, loading: false, failure: attempt }
      );
    });

    return () => {
      cancelled = true;
    };
  }, [api, attempt, loadExtra]);

  const reload = useCallback(() => {
    setState((current) => ({ ...current, loading: true }));
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, reload };
}
