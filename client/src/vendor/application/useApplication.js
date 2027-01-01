import { useCallback } from 'react';
import { useLoad } from '../../hooks/useLoad.js';

const nothingMore = async () => ({ ok: true, data: null });

// Loads the vendor's own application (see useLoad). "loadExtra" gets anything else the page
// cannot work without. Both must load, or neither counts. It must be the same function on
// every render.
export function useApplication(api, loadExtra = nothingMore) {
  const load = useCallback(
    async (client) => {
      const [result, extra] = await Promise.all([
        client.get('/vendor/application'),
        loadExtra(client),
      ]);
      if (!result.ok || !extra.ok) return { ok: false };
      return { ok: true, data: { application: result.data.application, extra: extra.data } };
    },
    [loadExtra]
  );
  const { data, ...state } = useLoad(api, load);
  return { ...state, application: data?.application ?? null, extra: data?.extra ?? null };
}
