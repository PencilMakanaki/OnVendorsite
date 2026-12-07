import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api as defaultApi } from '../services/api.js';

const AuthContext = createContext(null);

const LOADING = {
  status: 'loading',
  user: null,
  mfa: null,
  connectionProblem: false,
  signedOutOnPurpose: false,
};
const SIGNED_OUT = { ...LOADING, status: 'signedOut' };

function fromSessionData(data) {
  return {
    status: data.mfa?.stage === 'pending' ? 'pendingMfa' : 'signedIn',
    user: data.user,
    mfa: data.mfa,
    connectionProblem: false,
    signedOutOnPurpose: false,
  };
}

export function AuthProvider({ api = defaultApi, children }) {
  const [state, setState] = useState(LOADING);

  useEffect(() => {
    let cancelled = false;

    api.get('/auth/session').then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setState(fromSessionData(result.data));
      } else {
        const connectionProblem = ['NETWORK', 'TIMEOUT'].includes(result.error?.code);
        setState({ ...SIGNED_OUT, connectionProblem });
      }
    });

    const stopListening = api.onSessionLost(() => setState(SIGNED_OUT));
    return () => {
      cancelled = true;
      stopListening();
    };
  }, [api]);

  const applySession = useCallback((data) => setState(fromSessionData(data)), []);

  // Asks the server again who is signed in, for example after turning two-step
  // verification on or off (decision 87). Returns the API result.
  const reloadSession = useCallback(async () => {
    const result = await api.get('/auth/session');
    if (result.ok) setState(fromSessionData(result.data));
    return result;
  }, [api]);

  // "beforeSignOut" runs just before the person is signed out, so a screen can start
  // moving to another page. signedOutOnPurpose tells the route guards not to send
  // them to /login in the meantime (decision 80).
  const logout = useCallback(
    async (beforeSignOut) => {
      await api.post('/auth/logout', undefined, { authenticated: false });
      api.clearSession();
      beforeSignOut?.();
      setState({ ...SIGNED_OUT, signedOutOnPurpose: true });
    },
    [api]
  );

  // Returns the API result, so a screen can show an error when it fails.
  const logoutAll = useCallback(
    async (beforeSignOut) => {
      const result = await api.post('/auth/logout-all', {});
      if (result.ok) {
        api.clearSession();
        beforeSignOut?.();
        setState({ ...SIGNED_OUT, signedOutOnPurpose: true });
      }
      return result;
    },
    [api]
  );

  // For a screen that learns the server has ended the session (decision 78).
  const markSignedOut = useCallback(() => {
    api.clearSession();
    setState(SIGNED_OUT);
  }, [api]);

  const acknowledgeSignOut = useCallback(
    () =>
      setState((current) =>
        current.signedOutOnPurpose ? { ...current, signedOutOnPurpose: false } : current
      ),
    []
  );

  const value = useMemo(
    () => ({
      ...state,
      applySession,
      reloadSession,
      logout,
      logoutAll,
      markSignedOut,
      acknowledgeSignOut,
    }),
    [state, applySession, reloadSession, logout, logoutAll, markSignedOut, acknowledgeSignOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside an AuthProvider.');
  return value;
}