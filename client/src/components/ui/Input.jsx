import { forwardRef, useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from './Button.jsx';

const base =
  'w-full rounded-lg border border-line bg-surface px-3 text-sm text-fg placeholder:text-muted/70 transition-colors ' +
  'focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-60 ' +
  'aria-[invalid=true]:border-bad aria-[invalid=true]:ring-bad/20';

/** Wraps a control with an accessible label, hint and error message. */
export function Field({ label, error, hint, id, required, children }) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-[13px] font-medium text-fg">
          {label}{required && <span className="text-bad" aria-hidden> *</span>}
        </label>
      )}
      {children}
      {hint && !error && <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-xs text-bad">{error}</p>}
    </div>
  );
}

const aria = (id, error, hint) => ({
  'aria-invalid': error ? true : undefined,
  'aria-describedby': error ? `${id}-error` : hint ? `${id}-hint` : undefined,
});

export const Input = forwardRef(function Input({ label, error, hint, className, id, required, type = 'text', ...props }, ref) {
  const auto = useId();
  const fid = id || auto;
  const [passwordVisible, setPasswordVisible] = useState(false);
  return (
    <Field label={label} error={error} hint={hint} id={fid} required={required}>
      {type === 'password' ? (
        <div className="relative">
          <input ref={ref} id={fid} type={passwordVisible ? 'text' : 'password'} required={required} className={cn(base, 'h-9 pr-10', className)} {...aria(fid, error, hint)} {...props} />
          <button
            type="button"
            aria-label={passwordVisible ? 'Hide password' : 'Show password'}
            aria-pressed={passwordVisible}
            onClick={() => setPasswordVisible((visible) => !visible)}
            className="absolute inset-y-0 right-0 inline-flex w-9 items-center justify-center rounded-r-lg text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            {passwordVisible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
      ) : (
        <input ref={ref} id={fid} type={type} required={required} className={cn(base, 'h-9', className)} {...aria(fid, error, hint)} {...props} />
      )}
    </Field>
  );
});

export const Textarea = forwardRef(function Textarea({ label, error, hint, className, id, rows = 3, ...props }, ref) {
  const auto = useId();
  const fid = id || auto;
  return (
    <Field label={label} error={error} hint={hint} id={fid}>
      <textarea ref={ref} id={fid} rows={rows} className={cn(base, 'py-2 resize-y', className)} {...aria(fid, error, hint)} {...props} />
    </Field>
  );
});

export const Select = forwardRef(function Select({ label, error, hint, options = [], className, id, placeholder, ...props }, ref) {
  const auto = useId();
  const fid = id || auto;
  return (
    <Field label={label} error={error} hint={hint} id={fid}>
      <select ref={ref} id={fid} className={cn(base, 'h-9 pr-8', className)} {...aria(fid, error, hint)} {...props}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </Field>
  );
});
