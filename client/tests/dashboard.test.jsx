import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import Overview from '../src/pages/dashboard/Overview.jsx';
import Plans from '../src/pages/dashboard/Plans.jsx';
import Billing from '../src/pages/dashboard/Billing.jsx';
import Team from '../src/pages/dashboard/Team.jsx';
import { AppLayout } from '../src/components/layout/AppLayout.jsx';
import { TaskStatusChart, WeeklyActivityChart } from '../src/components/charts/Charts.jsx';
import { ApiError } from '../src/services/api.js';
import { billingApi, orgApi } from '../src/services/endpoints.js';
import { makeNotifications, makeOrg, renderApp } from './utils.jsx';

vi.mock('../src/services/endpoints.js', () => ({
  orgApi: { dashboard: vi.fn(), members: vi.fn(), invitations: vi.fn() },
  billingApi: { plans: vi.fn(), subscription: vi.fn(), checkout: vi.fn(), completePaypal: vi.fn(), invoices: vi.fn(), portal: vi.fn(), cancel: vi.fn() },
  workApi: {}, notificationApi: {}, authApi: {}, adminApi: {},
}));

const usage = (used, limit) => ({ used, limit, remaining: limit - used, percent: Math.round((used / limit) * 100) });
const dashboardData = {
  stats: { members: 2, activeWorkspaces: 1, totalTasks: 4, completedTasks: 1, apiRequestsThisMonth: 120, apiQuotaRemaining: 880 },
  subscription: { plan: 'free', planName: 'Free', status: 'none' },
  usage: { members: usage(2, 3), workspaces: usage(1, 2), activeTasks: usage(3, 50), apiRequests: usage(120, 1000), storage: usage(0, 50) },
  charts: {
    taskStatus: [{ status: 'todo', count: 1 }, { status: 'in_progress', count: 1 }, { status: 'in_review', count: 1 }, { status: 'completed', count: 1 }],
    weeklyActivity: Array.from({ length: 7 }, (_, i) => ({ day: `2026-11-${10 + i}`, created: i, completed: 1 })),
    apiUsage: [],
  },
  recentActivity: [{ id: 'a1', action: 'workspace.create', actor: { fullName: 'Olivia Owner' }, createdAt: new Date().toISOString() }],
};
const plans = {
  plans: [
    { slug: 'free', name: 'Free', price: 0, limits: { members: 3, workspaces: 2, activeTasks: 50, apiRequests: 1000 }, features: { analytics: 'basic', auditLogs: false, dataExport: false } },
    { slug: 'pro', name: 'Pro', price: 499, limits: { members: 15, workspaces: 20, activeTasks: 500, apiRequests: 10000 }, features: { analytics: 'advanced', auditLogs: true, dataExport: true } },
  ],
};

beforeEach(() => vi.clearAllMocks());

describe('Dashboard overview', () => {
  it('shows loading skeletons, then real statistics from the API', async () => {
    orgApi.dashboard.mockResolvedValue(dashboardData);
    renderApp(<Overview />);
    expect(screen.getAllByRole('status', { name: 'Loading' }).length).toBeGreaterThan(0);
    expect(await screen.findByText('Active workspaces')).toBeInTheDocument();
    expect(screen.getByText('Free')).toBeInTheDocument();
    expect(screen.getByText('880')).toBeInTheDocument(); // quota remaining
    expect(screen.getByText(/created a workspace/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Team members' })).toHaveAttribute('aria-valuenow', '67');
    expect(orgApi.dashboard).toHaveBeenCalledWith('org1');
  });

  it('shows an error state with a working retry button', async () => {
    orgApi.dashboard.mockRejectedValueOnce(new ApiError('Server exploded', 500, 'INTERNAL_ERROR')).mockResolvedValueOnce(dashboardData);
    renderApp(<Overview />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Server exploded');
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Active workspaces')).toBeInTheDocument();
  });
});

describe('charts', () => {
  it('describes task completion for assistive technology', () => {
    renderApp(<TaskStatusChart data={dashboardData.charts.taskStatus} />);
    expect(screen.getByRole('img', { name: /1 of 4 tasks completed/ })).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
  });
  it('renders the weekly activity chart', () => {
    renderApp(<WeeklyActivityChart data={dashboardData.charts.weeklyActivity} />);
    expect(screen.getByRole('img', { name: /last 7 days/ })).toBeInTheDocument();
  });
});

describe('role-based navigation', () => {
  const nav = (role) => {
    renderApp(<Routes><Route path="/app/:orgId" element={<AppLayout />}><Route index element={<div>home</div>} /></Route></Routes>, { route: '/app/org1', org: makeOrg({ role }) });
    return within(screen.getByRole('navigation', { name: 'Main' }));
  };
  const has = (n, name) => n.queryByRole('link', { name }) !== null;
  it('owner sees billing and management links', () => {
    const n = nav('owner');
    expect(has(n, 'Billing')).toBe(true);
    expect(has(n, 'Invitations')).toBe(true);
    expect(has(n, 'Audit logs')).toBe(true);
  });
  it('admin sees management links but not billing', () => {
    const n = nav('admin');
    expect(has(n, 'Invitations')).toBe(true);
    expect(has(n, 'Billing')).toBe(false);
  });
  it('member sees only the basics', () => {
    const n = nav('member');
    expect(has(n, 'Workspaces')).toBe(true);
    expect(has(n, 'Invitations')).toBe(false);
    expect(has(n, 'Usage')).toBe(false);
    expect(has(n, 'Billing')).toBe(false);
  });
});

describe('Team page role-based UI', () => {
  const members = { items: [{ userId: 'u1', fullName: 'Olivia Owner', email: 'o@x.com', role: 'owner' }, { userId: 'u2', fullName: 'Mia Member', email: 'm@x.com', role: 'member' }], pagination: { page: 1, limit: 10, total: 2, totalPages: 1 } };
  it('owner can invite, change roles and remove', async () => {
    orgApi.members.mockResolvedValue(members);
    renderApp(<Team />, { org: makeOrg({ role: 'owner' }) });
    expect(await screen.findAllByText('Mia Member')).not.toHaveLength(0);
    expect(screen.getByRole('button', { name: /invite member/i })).toBeInTheDocument();
    expect(screen.getAllByLabelText('Role for Mia Member').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Remove Mia Member' }).length).toBeGreaterThan(0);
  });
  it('member cannot see invite or management controls', async () => {
    orgApi.members.mockResolvedValue(members);
    renderApp(<Team />, { org: makeOrg({ role: 'member' }) });
    expect(await screen.findAllByText('Mia Member')).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: /invite member/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Role for Mia Member')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Mia Member' })).not.toBeInTheDocument();
  });
});

describe('Plans page (subscription upgrade prompts)', () => {
  beforeEach(() => {
    billingApi.plans.mockResolvedValue(plans);
    billingApi.subscription.mockResolvedValue({ billingMode: 'simulator', plan: plans.plans[0], status: 'none' });
  });

  describe('Billing page (PayPal return)', () => {
    it('confirms the approved subscription with the server and refreshes billing data', async () => {
      billingApi.subscription.mockResolvedValue({
        plan: { slug: 'free', name: 'Free', price: 0, currency: 'USD', limits: {}, features: {} },
        status: 'none',
        billingMode: 'paypal',
        paypalEnvironment: 'sandbox',
        cancelAtPeriodEnd: false,
      });
      billingApi.invoices.mockResolvedValue({ invoices: [] });
      billingApi.completePaypal.mockResolvedValue({ pending: false });
      const org = makeOrg();
      const { notif } = renderApp(<Billing />, {
        route: '/app/org1/billing?provider=paypal&checkout=success&subscription_id=I-SUB-1',
        org,
      });
      await waitFor(() => expect(billingApi.completePaypal).toHaveBeenCalledWith('org1', { subscriptionId: 'I-SUB-1' }));
      await waitFor(() => expect(notif.toast.success).toHaveBeenCalledWith('PayPal subscription updated'));
      expect(org.reload).toHaveBeenCalled();
    });
  });

  it('lets the owner upgrade and labels the simulator clearly', async () => {
    billingApi.checkout.mockResolvedValue({ simulated: true });
    const org = makeOrg({ role: 'owner', plan: 'free' });
    const { notif } = renderApp(<Plans />, { org });
    expect(await screen.findByRole('button', { name: 'Upgrade to Pro' })).toBeInTheDocument();
    expect(await screen.findByText(/Development billing simulator/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Current plan' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Start free trial' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Upgrade to Pro' }));
    await waitFor(() => expect(billingApi.checkout).toHaveBeenCalledWith('org1', { plan: 'pro', trial: false }));
    await waitFor(() => expect(notif.toast.success).toHaveBeenCalled());
  });

  it('routes plan-limit errors to the upgrade dialog instead of a plain toast', async () => {
    const err = new ApiError('Reduce your usage first', 409, 'DOWNGRADE_BLOCKED');
    billingApi.checkout.mockRejectedValue(err);
    const notif = makeNotifications();
    renderApp(<Plans />, { org: makeOrg({ role: 'owner', plan: 'free' }), notif });
    await userEvent.click(await screen.findByRole('button', { name: 'Upgrade to Pro' }));
    await waitFor(() => expect(notif.notifyError).toHaveBeenCalledWith(err));
  });

  it('non-owners cannot change the plan', async () => {
    renderApp(<Plans />, { org: makeOrg({ role: 'admin', plan: 'free' }) });
    expect(await screen.findAllByRole('button', { name: 'Owner can change plan' })).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Upgrade to Pro' })).not.toBeInTheDocument();
  });
});
