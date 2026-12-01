import { useEffect, useRef, useState } from 'react';
import { cn } from './Button.jsx';

/**
 * Generic dropdown. `trigger` receives { open, toggle } and returns the button.
 * Children can be any content (menus, notification lists). Closes on outside click and Escape.
 */
export function Dropdown({ trigger, children, align = 'right', width = 'w-64', label }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div
          role="menu"
          aria-label={label}
          className={cn('animate-in absolute z-40 mt-2 rounded-xl border border-line bg-surface p-1 shadow-pop', width, align === 'right' ? 'right-0' : 'left-0')}
          onClick={(e) => { if (e.target.closest('[data-close-on-click]')) setOpen(false); }}
        >
          {typeof children === 'function' ? children({ close: () => setOpen(false) }) : children}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ icon: Icon, children, danger, onClick, to: _to, ...props }) {
  return (
    <button
      role="menuitem"
      data-close-on-click
      onClick={onClick}
      className={cn('flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-surface-2', danger ? 'text-bad' : 'text-fg')}
      {...props}
    >
      {Icon && <Icon className="size-4 text-muted" aria-hidden />}
      {children}
    </button>
  );
}
