import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { AuthContext } from '../src/context/AuthContext.jsx';
import { OrganisationContext } from '../src/context/OrganisationContext.jsx';
import { NotificationContext } from '../src/context/NotificationContext.jsx';
import { ThemeProvider } from '../src/context/ThemeContext.jsx';

export const makeUser = (o = {}) => ({ _id: 'u1', fullName: 'Olivia Owner', email: 'olivia@example.com', globalRole: 'user', isEmailVerified: true, ...o });

export function makeAuth(o = {}) {
  const status = o.status || 'authenticated';
  return {
    status, user: status === 'authenticated' ? makeUser(o.user) : null, isAuthenticated: status === 'authenticated',
    login: vi.fn(), loginWithOtp: vi.fn(), logout: vi.fn(), updateUser: vi.fn(), refreshUser: vi.fn(), ...o.fns,
  };
}

export function makeOrg({ role = 'owner', plan = 'free', features = [], status = 'ready', ...o } = {}) {
  const current = { id: 'org1', name: 'Acme Inc', slug: 'acme-inc', plan, role, subscriptionStatus: 'none', trialEndsAt: null, ...o.current };
  return { status, orgs: [current], current, currentId: 'org1', role, features, error: null, reload: vi.fn(), reloadList: vi.fn(), ...o.extra };
}

export function makeNotifications(o = {}) {
  return {
    toasts: [], toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() }, dismiss: vi.fn(), notifyError: vi.fn(),
    upgrade: null, clearUpgrade: vi.fn(), notifications: [], unreadCount: 0, refresh: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn(), ...o,
  };
}

/** Render with the real context objects but test-controlled values. */
export function renderApp(ui, { route = '/', auth, org, notif } = {}) {
  const values = { auth: auth || makeAuth(), org: org || makeOrg(), notif: notif || makeNotifications() };
  const result = render(
    <MemoryRouter initialEntries={[route]}>
      <ThemeProvider>
        <AuthContext.Provider value={values.auth}>
          <NotificationContext.Provider value={values.notif}>
            <OrganisationContext.Provider value={values.org}>{ui}</OrganisationContext.Provider>
          </NotificationContext.Provider>
        </AuthContext.Provider>
      </ThemeProvider>
    </MemoryRouter>
  );
  return { ...result, ...values };
}
