import { createContext, useCallback, useEffect, useMemo, useReducer } from 'react';
import { useMatch } from 'react-router-dom';
import { orgApi } from '../services/endpoints.js';
import { useAuth } from '../hooks/useAuth.js';

export const OrganisationContext = createContext(null);

const initial = { status: 'idle', orgs: [], current: null, features: [], error: null };

export function orgReducer(state, action) {
  switch (action.type) {
    case 'LOADING': return { ...state, status: 'loading', error: null };
    case 'LIST_LOADED': return { ...state, status: 'ready', orgs: action.orgs };
    case 'CURRENT_LOADED': return { ...state, current: action.org, features: action.features };
    case 'CURRENT_CLEARED': return { ...state, current: null, features: [] };
    case 'ERROR': return { ...state, status: 'error', error: action.error };
    case 'RESET': return initial;
    default: return state;
  }
}

export function OrganisationProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [state, dispatch] = useReducer(orgReducer, initial);
  const match = useMatch('/app/:orgId/*');
  const orgId = match?.params.orgId;
  const validId = orgId && orgId !== 'new' ? orgId : null;

  const loadList = useCallback(async () => {
    dispatch({ type: 'LOADING' });
    try {
      const data = await orgApi.list();
      dispatch({ type: 'LIST_LOADED', orgs: data.organisations });
      return data.organisations;
    } catch (error) {
      dispatch({ type: 'ERROR', error });
      return [];
    }
  }, []);

  const loadCurrent = useCallback(async (id) => {
    try {
      const data = await orgApi.get(id);
      dispatch({ type: 'CURRENT_LOADED', org: data.organisation, features: data.features });
      try { localStorage.setItem('tf_last_org', id); } catch { /* ignore */ }
    } catch (error) {
      dispatch({ type: 'CURRENT_CLEARED' });
      dispatch({ type: 'ERROR', error });
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) loadList();
    else dispatch({ type: 'RESET' });
  }, [isAuthenticated, loadList]);

  useEffect(() => {
    if (isAuthenticated && validId) loadCurrent(validId);
    else dispatch({ type: 'CURRENT_CLEARED' });
  }, [isAuthenticated, validId, loadCurrent]);

  const reloadCurrent = useCallback(async () => {
    if (validId) await loadCurrent(validId);
    await loadList();
  }, [validId, loadCurrent, loadList]);

  const value = useMemo(
    () => ({ ...state, currentId: validId, role: state.current?.role || null, reload: reloadCurrent, reloadList: loadList }),
    [state, validId, reloadCurrent, loadList]
  );
  return <OrganisationContext.Provider value={value}>{children}</OrganisationContext.Provider>;
}
