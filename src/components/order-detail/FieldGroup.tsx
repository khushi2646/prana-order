import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Looks like `Field`, for a group of buttons (chips, a segmented switch, − / +).
 * `Field` is a <label>, which would pass a click on the caption to the first button inside it.
 */
export function FieldGroup({ label, hint, error, required, className, children }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; required?: boolean; className?: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={typeof label === 'string' ? label : undefined} className={cn('block', className)}>
      <span className="mb-1 block text-xs font-medium text-ink-2">{label}{required && <span className="ml-0.5 text-danger">*</span>}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-danger">{error}</span> : hint ? <span className="mt-1 block text-xs text-ink-3">{hint}</span> : null}
    </div>
  );
}
