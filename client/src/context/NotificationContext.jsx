import { createContext, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { notificationApi } from '../services/endpoints.js';
import { useAuth } from '../hooks/useAuth.js';

export const NotificationContext = createContext(null);

// Toast messages (transient UI feedback) are managed with a reducer.
export function toastReducer(state, action) {
  switch (action.type) {
    case 'ADD': return [...state, action.toast].slice(-4);
    case 'REMOVE': return state.filter((t) => t.id !== action.id);
    default: return state;
  }
}

const POLL_MS = 30000;

export function NotificationProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [toasts, dispatch] = useReducer(toastReducer, []);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const nextId = useRef(1);

  const push = useCallback((type, message, extra = {}) => {
    const id = nextId.current++;
    dispatch({ type: 'ADD', toast: { id, type, message, ...extra } });
    setTimeout(() => dispatch({ type: 'REMOVE', id }), extra.duration || 5000);
  }, []);
  const toast = useMemo(() => ({
    success: (m) => push('success', m),
    error: (m, extra) => push('error', m, extra),
    info: (m) => push('info', m),
  }), [push]);
  const dismiss = useCallback((id) => dispatch({ type: 'REMOVE', id }), []);

  // Plan-limit errors open the upgrade dialog; every other error becomes a toast.
  const [upgrade, setUpgrade] = useState(null);
  const clearUpgrade = useCallback(() => setUpgrade(null), []);
  const notifyError = useCallback((err) => {
    if (err?.isPlanLimit) setUpgrade({ message: err.message, code: err.code });
    else push('error', err?.message || 'Something went wrong');
  }, [push]);

  // In-app notifications are refreshed by polling (WebSockets are out of scope).
  const refresh = useCallback(async () => {
    try {
      const data = await notificationApi.list();
      setItems(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch { /* keep the previous list; the next poll will retry */ }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) { setItems([]); setUnreadCount(0); return undefined; }
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [isAuthenticated, refresh]);

  const markRead = useCallback(async (id) => {
    await notificationApi.read(id);
    setItems((l) => l.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
  }, []);
  const markAllRead = useCallback(async () => {
    await notificationApi.readAll();
    setItems((l) => l.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  }, []);

  const value = useMemo(
    () => ({ toasts, toast, dismiss, notifyError, upgrade, clearUpgrade, notifications: items, unreadCount, refresh, markRead, markAllRead }),
    [toasts, toast, dismiss, notifyError, upgrade, clearUpgrade, items, unreadCount, refresh, markRead, markAllRead]
  );
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}
