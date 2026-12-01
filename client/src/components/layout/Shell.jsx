import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronRight, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { cn } from '../ui/Button.jsx';
import { Toaster } from '../ui/Toaster.jsx';
import { UpgradeModal } from '../ui/UpgradeModal.jsx';
import { NotificationBell, ThemeToggle, UserMenu } from './TopbarParts.jsx';

export function Logo({ collapsed }) {
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label="TeamFlow home">
      <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-accent-fg">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden><path d="M5 7h14M5 12h9M5 17h12" /></svg>
      </span>
      {!collapsed && <span className="text-[15px] font-semibold tracking-tight">TeamFlow</span>}
    </Link>
  );
}

function NavItem({ item, collapsed, onNavigate }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) => cn(
        'group flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors',
        isActive ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:bg-surface-2 hover:text-fg',
        collapsed && 'justify-center'
      )}
    >
      <Icon className="size-[18px] shrink-0" aria-hidden />
      {!collapsed && <span className="truncate">{item.label}</span>}
      {collapsed && <span className="sr-only">{item.label}</span>}
    </NavLink>
  );
}

function Sidebar({ sections, collapsed, header, footer, onNavigate }) {
  return (
    <div className="flex h-full flex-col">
      <div className={cn('flex h-14 items-center border-b border-line px-3', collapsed ? 'justify-center' : 'px-4')}><Logo collapsed={collapsed} /></div>
      {header && <div className="p-3">{header}</div>}
      <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
        {sections.map((s) => (
          <div key={s.title || 'main'}>
            {s.title && !collapsed && <p className="mb-1.5 px-2.5 text-[11px] font-medium uppercase tracking-wider text-muted">{s.title}</p>}
            <div className="space-y-0.5">
              {s.items.map((item) => <NavItem key={item.to} item={item} collapsed={collapsed} onNavigate={onNavigate} />)}
            </div>
          </div>
        ))}
      </nav>
      {footer && <div className="border-t border-line p-3">{footer}</div>}
    </div>
  );
}

function Breadcrumbs({ labels }) {
  const { pathname } = useLocation();
  const parts = pathname.split('/').filter(Boolean);
  const crumbs = [];
  let path = '';
  parts.forEach((p, i) => {
    path += `/${p}`;
    const label = labels[p] ?? (/^[a-f\d]{24}$/i.test(p) ? null : p.replace(/-/g, ' '));
    const isId = /^[a-fd]{24}$/i.test(p);
    if (label) crumbs.push({ path, label, last: i === parts.length - 1 });
    else if (isId && i === parts.length - 1) crumbs.push({ path, label: parts[i - 1] === 'app' ? 'Dashboard' : 'Details', last: true });
  });
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 text-sm text-muted md:flex">
      {crumbs.map((c, i) => (
        <span key={c.path} className="flex items-center gap-1">
          {i > 0 && <ChevronRight className="size-3.5" aria-hidden />}
          {c.last ? <span aria-current="page" className="font-medium capitalize text-fg">{c.label}</span> : <Link to={c.path} className="capitalize hover:text-fg">{c.label}</Link>}
        </span>
      ))}
    </nav>
  );
}

/**
 * Generic application shell used by both the organisation app and the super-admin area.
 * Desktop: collapsible sidebar. Mobile: sidebar becomes a slide-in drawer.
 */
export function Shell({ sections, sidebarHeader, sidebarFooter, breadcrumbLabels = {}, topbarCenter, banner }) {
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('tf_sidebar') === '1'; } catch { return false; } });
  const [drawer, setDrawer] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => { try { localStorage.setItem('tf_sidebar', collapsed ? '1' : '0'); } catch { /* ignore */ } }, [collapsed]);
  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (e) => e.key === 'Escape' && setDrawer(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawer]);

  return (
    <div className="min-h-screen bg-bg">
      <a href="#main" className="sr-only z-50 rounded bg-accent px-3 py-2 text-accent-fg focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>

      <aside className={cn('fixed inset-y-0 left-0 z-30 hidden border-r border-line bg-surface transition-[width] duration-200 lg:block', collapsed ? 'w-[68px]' : 'w-64')}>
        <Sidebar sections={sections} collapsed={collapsed} header={sidebarHeader?.(collapsed)} footer={sidebarFooter?.(collapsed)} />
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50 animate-in" onClick={() => setDrawer(false)} aria-hidden />
          <aside className="animate-in absolute inset-y-0 left-0 w-72 max-w-[85%] border-r border-line bg-surface shadow-pop" aria-label="Navigation drawer">
            <button onClick={() => setDrawer(false)} aria-label="Close navigation" className="absolute right-3 top-3.5 rounded p-1 text-muted hover:bg-surface-2"><X className="size-4" /></button>
            <Sidebar sections={sections} header={sidebarHeader?.(false)} footer={sidebarFooter?.(false)} onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div className={cn('transition-[padding] duration-200', collapsed ? 'lg:pl-[68px]' : 'lg:pl-64')}>
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur">
          <button onClick={() => setDrawer(true)} aria-label="Open navigation" className="rounded-lg p-2 text-muted hover:bg-surface-2 lg:hidden"><Menu className="size-5" /></button>
          <button onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="hidden rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-fg lg:block">
            {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
          </button>
          <Breadcrumbs labels={breadcrumbLabels} />
          <div className="flex flex-1 justify-center">{topbarCenter}</div>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <NotificationBell />
            <div className="ml-1"><UserMenu /></div>
          </div>
        </header>
        {banner}
        <main id="main" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8"><Outlet /></main>
      </div>
      <Toaster />
      <UpgradeModal />
    </div>
  );
}
