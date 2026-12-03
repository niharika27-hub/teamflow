import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable } from '../src/components/ui/DataTable.jsx';
import { Pagination } from '../src/components/ui/Pagination.jsx';
import { ConfirmDialog } from '../src/components/ui/ConfirmDialog.jsx';
import { ProgressBar } from '../src/components/ui/ProgressBar.jsx';
import { UpgradeModal } from '../src/components/ui/UpgradeModal.jsx';
import { Input } from '../src/components/ui/Input.jsx';
import { useDebounce } from '../src/hooks/useDebounce.js';
import { authReducer } from '../src/context/AuthContext.jsx';
import { toastReducer } from '../src/context/NotificationContext.jsx';
import { makeNotifications, makeOrg, renderApp } from './utils.jsx';

const columns = [{ key: 'name', header: 'Name' }, { key: 'role', header: 'Role' }];

describe('DataTable states', () => {
  it('shows a loading skeleton', () => {
    renderApp(<DataTable columns={columns} rows={undefined} loading />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });
  it('shows an empty state with a message', () => {
    renderApp(<DataTable columns={columns} rows={[]} empty={{ title: 'No members', description: 'Invite someone.' }} />);
    expect(screen.getByText('No members')).toBeInTheDocument();
  });
  it('shows an error state and retries', async () => {
    const retry = vi.fn();
    renderApp(<DataTable columns={columns} rows={undefined} error={new Error('Boom')} onRetry={retry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Boom');
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(retry).toHaveBeenCalled();
  });
  it('renders rows', () => {
    renderApp(<DataTable columns={columns} rows={[{ _id: '1', name: 'Ada', role: 'admin' }]} />);
    expect(screen.getAllByText('Ada').length).toBeGreaterThan(0);
  });
});

describe('Pagination', () => {
  it('moves between pages and disables the edges', async () => {
    const onPage = vi.fn();
    renderApp(<Pagination pagination={{ page: 1, limit: 10, total: 25, totalPages: 3 }} onPage={onPage} />);
    expect(screen.getByText(/1–10 of 25/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPage).toHaveBeenCalledWith(2);
  });
});

describe('ConfirmDialog', () => {
  it('calls onConfirm then closes; Cancel does not confirm', async () => {
    const onConfirm = vi.fn().mockResolvedValue();
    const onClose = vi.fn();
    renderApp(<ConfirmDialog open title="Delete?" message="Sure?" confirmLabel="Delete it" onConfirm={onConfirm} onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Delete it' }));
    expect(onConfirm).toHaveBeenCalled();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
  });
  it('stays open when the action fails', async () => {
    const onClose = vi.fn();
    renderApp(<ConfirmDialog open title="Delete?" message="Sure?" confirmLabel="Delete it" onConfirm={() => Promise.reject(new Error('x'))} onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete it' }));
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Delete it' })).not.toHaveAttribute('aria-busy', 'true'));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('accessibility basics', () => {
  it('links input errors to the field', () => {
    renderApp(<Input label="Email" error="Required" />);
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Required');
    expect(input.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
  });
  it('keeps passwords hidden until the visibility button is clicked', async () => {
    renderApp(<Input label="Password" type="password" />);
    const input = screen.getByLabelText('Password');
    expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
  });
  it('exposes progress as a progressbar', () => {
    renderApp(<ProgressBar label="Workspaces" used={2} limit={2} />);
    expect(screen.getByRole('progressbar', { name: 'Workspaces' })).toHaveAttribute('aria-valuenow', '100');
  });
});

describe('subscription upgrade prompt', () => {
  const upgrade = { message: 'Your plan allows 2 workspaces. Upgrade your plan to add more.', code: 'PLAN_LIMIT_REACHED' };
  it('offers a link to the plans page to the owner', () => {
    renderApp(<UpgradeModal />, { org: makeOrg({ role: 'owner' }), notif: makeNotifications({ upgrade }) });
    expect(screen.getByText(/allows 2 workspaces/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view plans/i })).toHaveAttribute('href', '/app/org1/plans');
  });
  it('tells non-owners to ask the owner', () => {
    renderApp(<UpgradeModal />, { org: makeOrg({ role: 'member' }), notif: makeNotifications({ upgrade }) });
    expect(screen.getByText(/ask your organisation owner/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /view plans/i })).not.toBeInTheDocument();
  });
  it('renders nothing without a limit error', () => {
    renderApp(<UpgradeModal />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('hooks and reducers', () => {
  it('useDebounce delays value changes', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ v }) => useDebounce(v, 300), { initialProps: { v: 'a' } });
    rerender({ v: 'ab' });
    expect(result.current).toBe('a');
    act(() => { vi.advanceTimersByTime(300); });
    expect(result.current).toBe('ab');
    vi.useRealTimers();
  });
  it('authReducer moves through the auth states', () => {
    let s = authReducer({ status: 'loading', user: null }, { type: 'AUTHENTICATED', user: { id: 1 } });
    expect(s).toEqual({ status: 'authenticated', user: { id: 1 } });
    s = authReducer(s, { type: 'GUEST' });
    expect(s).toEqual({ status: 'guest', user: null });
  });
  it('toastReducer keeps at most four toasts and removes by id', () => {
    let s = [];
    for (let i = 1; i <= 6; i += 1) s = toastReducer(s, { type: 'ADD', toast: { id: i } });
    expect(s.map((t) => t.id)).toEqual([3, 4, 5, 6]);
    expect(toastReducer(s, { type: 'REMOVE', id: 4 }).map((t) => t.id)).toEqual([3, 5, 6]);
  });
});
