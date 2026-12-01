import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { FeatureGuard, ProtectedRoute, RoleGuard, SuperAdminRoute } from '../src/routes/guards.jsx';
import { makeAuth, makeOrg, renderApp } from './utils.jsx';

const routes = (el) => (
  <Routes>
    <Route path="/login" element={<div>Login page</div>} />
    <Route path="/secret" element={el} />
  </Routes>
);

describe('ProtectedRoute', () => {
  it('redirects guests to the login page', () => {
    renderApp(routes(<ProtectedRoute><div>Secret content</div></ProtectedRoute>), { route: '/secret', auth: makeAuth({ status: 'guest' }) });
    expect(screen.getByText('Login page')).toBeInTheDocument();
    expect(screen.queryByText('Secret content')).not.toBeInTheDocument();
  });

  it('renders the page for signed-in users', () => {
    renderApp(routes(<ProtectedRoute><div>Secret content</div></ProtectedRoute>), { route: '/secret' });
    expect(screen.getByText('Secret content')).toBeInTheDocument();
  });

  it('shows a loading state while the session is being restored', () => {
    renderApp(routes(<ProtectedRoute><div>Secret content</div></ProtectedRoute>), { route: '/secret', auth: makeAuth({ status: 'loading' }) });
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.queryByText('Secret content')).not.toBeInTheDocument();
  });
});

describe('SuperAdminRoute', () => {
  it('blocks normal users', () => {
    renderApp(routes(<SuperAdminRoute><div>Admin area</div></SuperAdminRoute>), { route: '/secret' });
    expect(screen.getByText('Admin access required')).toBeInTheDocument();
    expect(screen.queryByText('Admin area')).not.toBeInTheDocument();
  });
  it('allows super admins', () => {
    renderApp(routes(<SuperAdminRoute><div>Admin area</div></SuperAdminRoute>), { route: '/secret', auth: makeAuth({ user: { globalRole: 'superadmin' } }) });
    expect(screen.getByText('Admin area')).toBeInTheDocument();
  });
});

describe('RoleGuard', () => {
  it.each([['owner', true], ['admin', true], ['member', false]])('role %s allowed=%s', (role, allowed) => {
    renderApp(<RoleGuard roles={['owner', 'admin']}><div>Manage team</div></RoleGuard>, { org: makeOrg({ role }) });
    if (allowed) expect(screen.getByText('Manage team')).toBeInTheDocument();
    else expect(screen.getByText('You do not have access to this page')).toBeInTheDocument();
  });
});

describe('FeatureGuard', () => {
  it('shows an upgrade prompt for the owner when the feature is unavailable', () => {
    renderApp(<FeatureGuard feature="audit_logs"><div>Logs</div></FeatureGuard>, { org: makeOrg({ role: 'owner', features: [] }) });
    expect(screen.queryByText('Logs')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View plans' })).toHaveAttribute('href', '/app/org1/plans');
  });
  it('does not show the plans button to non-owners', () => {
    renderApp(<FeatureGuard feature="audit_logs"><div>Logs</div></FeatureGuard>, { org: makeOrg({ role: 'admin', features: [] }) });
    expect(screen.queryByRole('link', { name: 'View plans' })).not.toBeInTheDocument();
  });
  it('renders the feature when enabled', () => {
    renderApp(<FeatureGuard feature="audit_logs"><div>Logs</div></FeatureGuard>, { org: makeOrg({ features: ['audit_logs'] }) });
    expect(screen.getByText('Logs')).toBeInTheDocument();
  });
});
