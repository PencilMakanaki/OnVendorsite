import { vi } from 'vitest';

export const customerUser = {
  id: '1',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Obi',
  role: 'customer',
  permissions: [],
  mfaEnabled: false,
  mfaRequired: false,
};

export function sessionData({ stage = 'complete', user = customerUser } = {}) {
  return {
    user,
    portal: 'storefront',
    csrfToken: 't',
    accessExpiresAt: '2030-01-01T00:00:00.000Z',
    absoluteExpiresAt: '2030-02-01T00:00:00.000Z',
    mfa: { stage, enrolled: Boolean(user.mfaEnabled), required: false },
  };
}

export const okReply = (data = {}, status = 200) => ({ ok: true, status, data });
export const errorReply = (status, error) => ({ ok: false, status, error });

// "session" is what GET /auth/session answers. null means it never finishes, so the
// provider stays in its loading state and no state changes happen after a test.
export function createFakeApi({ session, post } = {}) {
  let lost = () => {};
  return {
    get: vi.fn(() => (session === null ? new Promise(() => {}) : Promise.resolve(session))),
    post: vi.fn(post ?? (async () => okReply({ message: 'ok' }))),
    clearSession: vi.fn(),
    onSessionLost: vi.fn((callback) => {
      lost = callback;
      return () => {};
    }),
    triggerLost: () => lost(),
  };
}

export const idleApi = () => createFakeApi({ session: null });

export const signedOutApi = (post) =>
  createFakeApi({
    session: errorReply(401, { code: 'UNAUTHENTICATED', message: 'Please log in.' }),
    post,
  });

export const signedInApi = (post, options) =>
  createFakeApi({ session: okReply(sessionData(options)), post });

export const pendingApi = (post) =>
  createFakeApi({ session: okReply(sessionData({ stage: 'pending' })), post });