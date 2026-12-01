import { Link } from 'react-router-dom';
import { Logo } from './Shell.jsx';
import { ThemeToggle } from './TopbarParts.jsx';
import { Toaster } from '../ui/Toaster.jsx';
import { UpgradeModal } from '../ui/UpgradeModal.jsx';

export function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <header className="flex h-14 items-center justify-between px-4 sm:px-6"><Logo /><ThemeToggle /></header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-8 sm:items-center sm:pt-0">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
          <div className="mt-6 rounded-xl border border-line bg-surface p-6 shadow-card">{children}</div>
          {footer && <p className="mt-5 text-center text-sm text-muted">{footer}</p>}
          <p className="mt-8 text-center text-xs text-muted"><Link to="/privacy" className="hover:text-fg">Privacy</Link></p>
        </div>
      </main>
      <Toaster />
      <UpgradeModal />
    </div>
  );
}
