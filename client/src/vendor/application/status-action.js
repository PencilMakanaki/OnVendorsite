const LOST = ['NETWORK', 'TIMEOUT'];

// Sends or withdraws, and is honest about a lost connection: the server may have done it
// without our hearing of it, so the real status is read before anyone tries again
// (decision 152). "expected" is the status afterwards. Returns { done: true },
// { unsure: true } when nothing can be known, or { error }.
export async function changeStatus(api, path, expected) {
  const result = await api.post(path, {});
  if (result.ok) return { done: true };
  if (!LOST.includes(result.error?.code)) return { error: result.error };

  const current = await api.get('/vendor/application');
  if (!current.ok) return { unsure: true };
  if (current.data.application?.status === expected) return { done: true };
  return {
    error: {
      code: 'LOST',
      message: 'The connection was lost and nothing was changed. Please try again.',
    },
  };
}
