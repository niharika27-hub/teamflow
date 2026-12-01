import { createContext, useCallback, useEffect, useMemo, useReducer } from 'react';
import { authApi } from '../services/endpoints.js';
import { refreshSession, setAccessToken, setAuthFailureHandler } from '../services/api.js';

export const AuthContext = createContext(null);

// useReducer holds the auth state machine: loading -> authenticated | guest
const initial = { status: 'loading', user: null };

export function authReducer(state, action) {
  switch (action.type) {
    case 'AUTHENTICATED': return { status: 'authenticated', user: action.user };
    case 'USER_UPDATED': return { ...state, user: action.user };
    case 'GUEST': return { status: 'guest', user: null };
    default: return state;
  }
}

export function AuthProvider({ children }) {
  const [state, dispatch] = useReducer(authReducer, initial);

  // Restore the session on page load using the HttpOnly refresh cookie.
  useEffect(() => {
    let cancelled = false;
    refreshSession()
      .then((data) => !cancelled && dispatch({ type: 'AUTHENTICATED', user: data.user }))
      .catch(() => !cancelled && dispatch({ type: 'GUEST' }));
    setAuthFailureHandler(() => dispatch({ type: 'GUEST' }));
    return () => { cancelled = true; };
  }, []);

  const login = useCallback(async (credentials) => {
    const data = await authApi.login(credentials);
    setAccessToken(data.accessToken);
    dispatch({ type: 'AUTHENTICATED', user: data.user });
    return data;
  }, []);

  const loginWithOtp = useCallback(async (payload) => {
    const data = await authApi.verifyLoginOtp(payload);
    setAccessToken(data.accessToken);
    dispatch({ type: 'AUTHENTICATED', user: data.user });
    return data;
  }, []);

  const logout = useCallback(async () => {
    try { await authApi.logout(); } catch { /* the session is cleared locally either way */ }
    setAccessToken(null);
    dispatch({ type: 'GUEST' });
  }, []);

  const updateUser = useCallback((user) => dispatch({ type: 'USER_UPDATED', user }), []);
  const refreshUser = useCallback(async () => {
    const data = await authApi.me();
    dispatch({ type: 'USER_UPDATED', user: data.user });
  }, []);

  const value = useMemo(
    () => ({ ...state, isAuthenticated: state.status === 'authenticated', login, loginWithOtp, logout, updateUser, refreshUser }),
    [state, login, loginWithOtp, logout, updateUser, refreshUser]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
