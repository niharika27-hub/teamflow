import { Link, NavLink, Outlet } from 'react-router-dom';
import { Logo } from './Shell.jsx';
import { ThemeToggle } from './TopbarParts.jsx';
import { Button } from '../ui/Button.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { Toaster } from '../ui/Toaster.jsx';

const link = ({ isActive }) => `text-sm transition-colors ${isActive ? 'font-medium text-fg' : 'text-muted hover:text-fg'}`;

export function PublicLayout() {
  const { isAuthenticated } = useAuth();
  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Logo />
          <nav aria-label="Primary" className="flex flex-1 items-center gap-5">
            <NavLink to="/features" className={link}>Features</NavLink>
            <NavLink to="/pricing" className={link}>Pricing</NavLink>
          </nav>
          <ThemeToggle />
          {isAuthenticated ? (
            <Link to="/app"><Button size="sm">Open app</Button></Link>
          ) : (
            <>
              <Link to="/login" className="hidden text-sm text-muted hover:text-fg sm:block">Log in</Link>
              <Link to="/register"><Button size="sm">Get started</Button></Link>
            </>
          )}
        </div>
      </header>
      <main className="flex-1"><Outlet /></main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-8 text-sm text-muted sm:flex-row sm:px-6">
          <p>© {new Date().getFullYear()} TeamFlow. Built as a MERN SaaS starter.</p>
          <div className="flex gap-5">
            <Link to="/features" className="hover:text-fg">Features</Link>
            <Link to="/pricing" className="hover:text-fg">Pricing</Link>
            <Link to="/privacy" className="hover:text-fg">Privacy</Link>
          </div>
        </div>
      </footer>
      <Toaster />
    </div>
  );
}
