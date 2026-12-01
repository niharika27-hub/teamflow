import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, ChevronsUpDown, FolderKanban, ListChecks, LogOut, Moon, Plus, Search, Settings, ShieldCheck, Sun, User } from 'lucide-react';
import { Dropdown, MenuItem } from '../ui/Dropdown.jsx';
import { Avatar } from '../ui/Avatar.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useTheme } from '../../hooks/useTheme.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { workApi } from '../../services/endpoints.js';
import { timeAgo } from '../../utils/format.js';
import { cn } from '../ui/Button.jsx';

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button onClick={toggle} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} className="rounded-lg p-2 text-muted transition-colors hover:bg-surface-2 hover:text-fg">
      {theme === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </button>
  );
}

export function OrgSwitcher({ collapsed }) {
  const { orgs, current, currentId } = useOrganisation();
  const navigate = useNavigate();
  const shown = current || orgs.find((o) => o.id === currentId);
  return (
    <Dropdown
      align="left"
      width="w-64"
      label="Switch organisation"
      trigger={({ toggle, open }) => (
        <button
          onClick={toggle}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="Switch organisation"
          className="flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-left transition-colors hover:bg-surface-2"
        >
          <Avatar name={shown?.name || '?'} src={shown?.logo} kind="logos" size="sm" square />
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{shown?.name || 'Select organisation'}</span>
              <ChevronsUpDown className="size-4 shrink-0 text-muted" aria-hidden />
            </>
          )}
        </button>
      )}
    >
      <p className="px-2.5 py-1.5 text-xs font-medium uppercase tracking-wide text-muted">Organisations</p>
      {orgs.map((o) => (
        <MenuItem key={o.id} onClick={() => navigate(`/app/${o.id}`)}>
          <Avatar name={o.name} src={o.logo} kind="logos" size="xs" square />
          <span className="flex-1 truncate">{o.name}</span>
          {o.id === currentId && <Check className="size-4 text-accent" aria-label="Current organisation" />}
        </MenuItem>
      ))}
      <div className="my-1 border-t border-line" />
      <MenuItem icon={Plus} onClick={() => navigate('/app/new')}>Create organisation</MenuItem>
    </Dropdown>
  );
}

export function NotificationBell() {
  const { notifications, unreadCount, markRead, markAllRead, refresh } = useNotifications();
  const { currentId } = useOrganisation();
  const navigate = useNavigate();
  return (
    <Dropdown
      width="w-80"
      label="Notifications"
      trigger={({ toggle, open }) => (
        <button
          onClick={() => { toggle(); if (!open) refresh(); }}
          aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
          aria-expanded={open}
          className="relative rounded-lg p-2 text-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <Bell className="size-[18px]" />
          {unreadCount > 0 && (
            <span className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-4 text-accent-fg">{unreadCount > 9 ? '9+' : unreadCount}</span>
          )}
        </button>
      )}
    >
      <div className="flex items-center justify-between px-2.5 py-1.5">
        <p className="text-sm font-semibold">Notifications</p>
        <button onClick={markAllRead} disabled={!unreadCount} className="text-xs text-accent disabled:text-muted disabled:opacity-60">Mark all as read</button>
      </div>
      <div className="max-h-80 overflow-y-auto">
        {notifications.length === 0 && <p className="px-3 py-8 text-center text-sm text-muted">You are all caught up.</p>}
        {notifications.slice(0, 8).map((n) => (
          <button
            key={n._id}
            onClick={() => !n.isRead && markRead(n._id)}
            className={cn('flex w-full gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-surface-2', !n.isRead && 'bg-accent-soft/50')}
          >
            <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.isRead ? 'bg-transparent' : 'bg-accent')} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{n.title}</span>
              <span className="line-clamp-2 text-xs text-muted">{n.message}</span>
              <span className="mt-0.5 block text-[11px] text-muted">{timeAgo(n.createdAt)}</span>
            </span>
          </button>
        ))}
      </div>
      {currentId && (
        <div className="border-t border-line p-1">
          <MenuItem onClick={() => navigate(`/app/${currentId}/notifications`)}>View all notifications</MenuItem>
        </div>
      )}
    </Dropdown>
  );
}

export function UserMenu() {
  const { user, logout } = useAuth();
  const { currentId } = useOrganisation();
  const navigate = useNavigate();
  const base = currentId ? `/app/${currentId}` : '/app';
  return (
    <Dropdown
      label="Account menu"
      trigger={({ toggle, open }) => (
        <button onClick={toggle} aria-label="Account menu" aria-expanded={open} className="rounded-full ring-offset-2 ring-offset-bg transition hover:ring-2 hover:ring-line">
          <Avatar name={user?.fullName} src={user?.avatar} size="sm" />
        </button>
      )}
    >
      <div className="border-b border-line px-2.5 py-2">
        <p className="truncate text-sm font-medium">{user?.fullName}</p>
        <p className="truncate text-xs text-muted">{user?.email}</p>
      </div>
      <MenuItem icon={User} onClick={() => navigate(`${base}/account/profile`)}>Profile</MenuItem>
      <MenuItem icon={ShieldCheck} onClick={() => navigate(`${base}/account/security`)}>Security</MenuItem>
      {user?.globalRole === 'superadmin' && <MenuItem icon={Settings} onClick={() => navigate('/admin')}>Platform admin</MenuItem>}
      <div className="my-1 border-t border-line" />
      <MenuItem icon={LogOut} onClick={async () => { await logout(); navigate('/login'); }}>Log out</MenuItem>
    </Dropdown>
  );
}

/** Global search across the current organisation's workspaces and tasks (debounced, API-backed). */
export function GlobalSearch() {
  const { currentId } = useOrganisation();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ loading: false, workspaces: [], tasks: [], error: null });
  const debounced = useDebounce(q, 350);
  const box = useRef(null);
  const input = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); } };
    const onDown = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, []);

  useEffect(() => {
    if (!currentId || debounced.trim().length < 2) { setState({ loading: false, workspaces: [], tasks: [], error: null }); return undefined; }
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    Promise.all([
      workApi.workspaces(currentId, { search: debounced, limit: 5 }),
      workApi.orgTasks(currentId, { search: debounced, limit: 5 }),
    ])
      .then(([w, t]) => live && setState({ loading: false, workspaces: w.items, tasks: t.items, error: null }))
      .catch((error) => live && setState({ loading: false, workspaces: [], tasks: [], error }));
    return () => { live = false; };
  }, [debounced, currentId]);

  const go = (path) => { setOpen(false); setQ(''); navigate(path); };
  const empty = useMemo(() => !state.loading && !state.error && debounced.trim().length >= 2 && !state.workspaces.length && !state.tasks.length, [state, debounced]);

  if (!currentId) return <div className="flex-1" />;
  return (
    <div ref={box} className="relative hidden max-w-md flex-1 sm:block">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <input
        ref={input}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        type="search"
        aria-label="Search workspaces and tasks"
        placeholder="Search workspaces and tasks…"
        className="h-9 w-full rounded-lg border border-line bg-surface-2/60 pl-9 pr-12 text-sm placeholder:text-muted/70 focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/20 [&::-webkit-search-cancel-button]:hidden"
      />
      <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-line px-1.5 text-[10px] text-muted lg:block">Ctrl K</kbd>
      {open && debounced.trim().length >= 2 && (
        <div className="animate-in absolute left-0 right-0 z-40 mt-2 max-h-96 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-pop" role="listbox" aria-label="Search results">
          {state.loading && <p className="px-3 py-4 text-sm text-muted">Searching…</p>}
          {state.error && <p className="px-3 py-4 text-sm text-bad">{state.error.message}</p>}
          {empty && <p className="px-3 py-4 text-sm text-muted">No results for “{debounced}”.</p>}
          {state.workspaces.length > 0 && <p className="px-2.5 pt-2 text-xs font-medium uppercase tracking-wide text-muted">Workspaces</p>}
          {state.workspaces.map((w) => (
            <MenuItem key={w._id} icon={FolderKanban} onClick={() => go(`/app/${currentId}/workspaces/${w._id}`)}>{w.name}</MenuItem>
          ))}
          {state.tasks.length > 0 && <p className="px-2.5 pt-2 text-xs font-medium uppercase tracking-wide text-muted">Tasks</p>}
          {state.tasks.map((t) => (
            <MenuItem key={t._id} icon={ListChecks} onClick={() => go(`/app/${currentId}/workspaces/${t.workspaceId}`)}>{t.title}</MenuItem>
          ))}
        </div>
      )}
    </div>
  );
}
