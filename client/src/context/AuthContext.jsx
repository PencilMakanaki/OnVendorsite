import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api as defaultApi } from '../services/api.js';

const AuthContext = createContext(null);

const LOADING = { status: 'loading', user: null, mfa: null, connectionProblem: false };
const SIGNED_OUT = { status: 'signedOut', user: null, mfa: null, connectionProblem: false };

function fromSessionData(data) {
  return {
    status: data.mfa?.stage === 'pending' ? 'pendingMfa' : 'signedIn',
    user: data.user,
    mfa: data.mfa,
    connectionProblem: false,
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

  const logout = useCallback(async () => {
    await api.post('/auth/logout', undefined, { authenticated: false });
    api.clearSession();
    setState(SIGNED_OUT);
  }, [api]);

  const value = useMemo(
    () => ({ ...state, applySession, logout }),
    [state, applySession, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside an AuthProvider.');
  return value;
}