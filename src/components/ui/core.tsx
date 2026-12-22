'use client';
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronLeft, Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { Tone } from '@/lib/domain';

// ── Button ────────────────────────────────────────────────────────────────────

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost' | 'soft';
type Size = 'xs' | 'sm' | 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-brand text-brand-on shadow-xs hover:bg-brand-strong active:bg-brand-strong',
  secondary: 'bg-surface text-ink border border-line-strong shadow-xs hover:bg-sunken',
  ghost: 'text-ink-2 hover:bg-sunken hover:text-ink',
  soft: 'bg-brand-soft text-brand hover:bg-brand/15',
  danger: 'bg-danger text-white shadow-xs hover:opacity-90',
  'danger-ghost': 'text-danger hover:bg-danger-soft',
};
const SIZE: Record<Size, string> = {
  xs: 'h-6 px-2 text-xs gap-1 rounded',
  sm: 'h-7 px-2.5 text-sm gap-1.5 rounded-md',
  md: 'h-9 px-3.5 text-base gap-2 rounded-md',
  lg: 'h-10 px-4 text-md gap-2 rounded-md',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant; size?: Size; loading?: boolean; icon?: ReactNode; iconRight?: ReactNode; block?: boolean;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon, iconRight, block, className, children, disabled, type = 'button', ...rest }, ref) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading}
      className={cn('inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-colors duration-100 disabled:pointer-events-none disabled:opacity-50',
        VARIANT[variant], SIZE[size], block && 'w-full', className)} {...rest}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
      {iconRight}
    </button>
  );
});

/** Square icon-only button. Always pass `label` (used as tooltip and for screen readers). */
export const IconButton = forwardRef<HTMLButtonElement, Omit<ButtonProps, 'icon' | 'iconRight' | 'block'> & { label: string }>(function IconButton(
  { variant = 'ghost', size = 'sm', label, className, children, loading, disabled, type = 'button', ...rest }, ref) {
  const box = { xs: 'h-6 w-6', sm: 'h-7 w-7', md: 'h-9 w-9', lg: 'h-10 w-10' }[size];
  return (
    <button ref={ref} type={type} title={label} aria-label={label} disabled={disabled || loading}
      className={cn('inline-flex shrink-0 items-center justify-center rounded-md transition-colors duration-100 disabled:pointer-events-none disabled:opacity-40', VARIANT[variant], box, className)} {...rest}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : children}
    </button>
  );
});

export function LinkButton({ href, variant = 'secondary', size = 'md', icon, className, children, ...rest }:
  { href: string; variant?: Variant; size?: Size; icon?: ReactNode; className?: string; children?: ReactNode; target?: string; rel?: string; onMouseEnter?: () => void }) {
  return (
    <Link href={href} className={cn('inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-colors duration-100', VARIANT[variant], SIZE[size], className)} {...rest}>
      {icon}{children}
    </Link>
  );
}

// ── Form controls ─────────────────────────────────────────────────────────────

type CtlSize = 'sm' | 'md' | 'lg';
/** Literal class names (Tailwind only keeps classes it can see spelled out). */
export const CTL: Record<CtlSize, string> = { sm: 'control-sm', md: 'control-md', lg: 'control-lg' };
export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'prefix'> {
  size?: CtlSize; invalid?: boolean; prefix?: ReactNode; suffix?: ReactNode;
}
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ size = 'md', invalid, prefix, suffix, className, ...rest }, ref) {
  const input = <input ref={ref} className={cn('control', CTL[size], invalid && 'control-invalid', prefix && 'pl-8', suffix && 'pr-8', !prefix && !suffix && className)} {...rest} />;
  if (!prefix && !suffix) return input;
  return (
    <div className={cn('relative', className)}>
      {prefix && <span className="pointer-events-none absolute left-2.5 top-1/2 flex -translate-y-1/2 items-center text-ink-3 [&>svg]:h-4 [&>svg]:w-4">{prefix}</span>}
      {input}
      {suffix && <span className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center text-sm text-ink-3">{suffix}</span>}
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(function Textarea({ invalid, className, rows = 3, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} className={cn('control resize-y py-2 leading-relaxed', invalid && 'control-invalid', className)} {...rest} />;
});

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> { size?: CtlSize; invalid?: boolean; placeholder?: string; options?: (string | { value: string; label: string })[] }
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ size = 'md', invalid, className, placeholder, options, children, ...rest }, ref) {
  return (
    <div className={cn('relative', className)}>
      <select ref={ref} className={cn('control cursor-pointer pr-8', CTL[size], invalid && 'control-invalid', rest.value === '' && 'text-ink-3')} {...rest}>
        {placeholder != null && <option value="">{placeholder}</option>}
        {options?.map(o => typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>)}
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
    </div>
  );
});

/** Label + control + optional hint / error. */
/** Pass `group` when the content is a set of buttons (chips, segmented switch) so clicking the caption does not press the first one. */
export function Field({ label, hint, error, required, className, children, action, group }:
  { label?: ReactNode; hint?: ReactNode; error?: ReactNode; required?: boolean; className?: string; children: ReactNode; action?: ReactNode; group?: boolean }) {
  const Wrap = group ? 'div' : 'label';
  return (
    <Wrap className={cn('block', className)}>
      {(label || action) && (
        <span className="mb-1 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-ink-2">{label}{required && <span className="ml-0.5 text-danger">*</span>}</span>
          {action}
        </span>
      )}
      {children}
      {error ? <span className="mt-1 block text-xs text-danger">{error}</span> : hint ? <span className="mt-1 block text-xs text-ink-3">{hint}</span> : null}
    </Wrap>
  );
}

export function Checkbox({ checked, onChange, label, className, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; className?: string; disabled?: boolean }) {
  return (
    <label className={cn('inline-flex cursor-pointer select-none items-center gap-2 text-base text-ink', disabled && 'cursor-not-allowed opacity-50', className)}>
      <input type="checkbox" className="h-4 w-4 rounded border-line-strong accent-[rgb(var(--brand))]" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function Switch({ checked, onChange, label, className, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; className?: string; disabled?: boolean }) {
  return (
    <label className={cn('inline-flex cursor-pointer select-none items-center gap-2 text-base text-ink', disabled && 'cursor-not-allowed opacity-50', className)}>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors', checked ? 'bg-brand' : 'bg-line-strong')}>
        <span className={cn('absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform', checked && 'translate-x-4')} />
      </button>
      {label}
    </label>
  );
}

// ── Badges ────────────────────────────────────────────────────────────────────

const TONE: Record<Tone, string> = {
  neutral: 'bg-sunken text-ink-2', brand: 'bg-brand-soft text-brand', gold: 'bg-gold-soft text-gold', ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn', danger: 'bg-danger-soft text-danger', info: 'bg-info-soft text-info', violet: 'bg-violet-soft text-violet',
};
const DOT: Record<Tone, string> = { neutral: 'bg-ink-3', brand: 'bg-brand', gold: 'bg-gold', ok: 'bg-ok', warn: 'bg-warn', danger: 'bg-danger', info: 'bg-info', violet: 'bg-violet' };
export const toneClass = (t: Tone) => TONE[t];
export const toneDot = (t: Tone) => DOT[t];

export function Badge({ tone = 'neutral', dot, size = 'sm', className, children }: { tone?: Tone; dot?: boolean; size?: 'sm' | 'md'; className?: string; children: ReactNode }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full font-medium', size === 'sm' ? 'h-5 px-2 text-2xs' : 'h-6 px-2.5 text-xs', TONE[tone], className)}>
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', DOT[tone])} />}
      {children}
    </span>
  );
}

/** Toggleable filter pill. */
export function Chip({ active, onClick, children, count, className }: { active?: boolean; onClick?: () => void; children: ReactNode; count?: number; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={cn('inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-sm font-medium transition-colors',
        active ? 'border-brand bg-brand text-brand-on' : 'border-line-strong bg-surface text-ink-2 hover:border-ink-3 hover:text-ink', className)}>
      {children}
      {count != null && <span className={cn('num text-2xs', active ? 'opacity-80' : 'text-ink-3')}>{count}</span>}
    </button>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded border border-line-strong bg-surface px-1 font-sans text-2xs font-medium text-ink-3', className)}>{children}</kbd>;
}

// ── Layout ────────────────────────────────────────────────────────────────────

export function Card({ className, children, pad = true, ...rest }: { className?: string; children: ReactNode; pad?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('card', pad && 'p-4', className)} {...rest}>{children}</div>;
}

export function SectionTitle({ children, action, className, count }: { children: ReactNode; action?: ReactNode; className?: string; count?: number }) {
  return (
    <div className={cn('mb-2.5 flex items-center justify-between gap-3', className)}>
      <h2 className="flex items-center gap-2 text-md font-semibold text-ink">{children}{count != null && <span className="num rounded-full bg-sunken px-1.5 text-2xs font-medium text-ink-3">{count}</span>}</h2>
      {action}
    </div>
  );
}

/** Standard page frame: sticky title bar + padded, width-limited content. */
export function Page({ title, subtitle, back, actions, tabs, children, width = 'wide', className }:
  { title: ReactNode; subtitle?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; tabs?: ReactNode; children: ReactNode; width?: 'narrow' | 'default' | 'wide' | 'full'; className?: string }) {
  const max = { narrow: 'max-w-3xl', default: 'max-w-5xl', wide: 'max-w-[1400px]', full: 'max-w-none' }[width];
  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-20 border-b border-line bg-canvas/90 backdrop-blur-md">
        <div className={cn('mx-auto px-4 md:px-8', max)}>
          <div className="flex min-h-[60px] flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
            <div className="min-w-0 flex-1">
              {back && (
                <Link href={back.href} className="-ml-1 mb-0.5 inline-flex items-center gap-0.5 text-xs font-medium text-ink-3 hover:text-ink">
                  <ChevronLeft className="h-3.5 w-3.5" />{back.label}
                </Link>
              )}
              <h1 className="truncate font-display text-[26px] leading-8 text-ink">{title}</h1>
              {subtitle && <p className="truncate text-sm text-ink-3">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
          {tabs}
        </div>
      </header>
      <div className={cn('mx-auto px-4 py-5 md:px-8 md:py-6', max, className)}>{children}</div>
    </div>
  );
}

/** Underlined tabs, usually passed to <Page tabs>. */
export function Tabs<T extends string>({ value, onChange, tabs, className }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode; count?: number; icon?: ReactNode }[]; className?: string }) {
  return (
    <div role="tablist" className={cn('-mb-px flex gap-5 overflow-x-auto', className)}>
      {tabs.map(t => (
        <button key={t.value} role="tab" type="button" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={cn('flex h-9 shrink-0 items-center gap-1.5 border-b-2 text-base font-medium transition-colors [&>svg]:h-4 [&>svg]:w-4',
            value === t.value ? 'border-brand text-ink' : 'border-transparent text-ink-3 hover:text-ink')}>
          {t.icon}{t.label}
          {t.count != null && <span className={cn('num rounded-full px-1.5 text-2xs', value === t.value ? 'bg-brand-soft text-brand' : 'bg-sunken text-ink-3')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Pill-style segmented switch for 2–5 options. */
export function Segmented<T extends string>({ value, onChange, options, size = 'md', className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; icon?: ReactNode }[]; size?: 'sm' | 'md'; className?: string }) {
  return (
    <div className={cn('inline-flex shrink-0 rounded-md bg-sunken p-0.5', className)}>
      {options.map(o => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cn('inline-flex items-center gap-1.5 rounded px-2.5 font-medium transition-colors [&>svg]:h-3.5 [&>svg]:w-3.5', size === 'sm' ? 'h-6 text-xs' : 'h-8 text-sm',
            value === o.value ? 'bg-surface text-ink shadow-card' : 'text-ink-3 hover:text-ink')}>
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, sub, tone, icon, onClick, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: Tone; icon?: ReactNode; onClick?: () => void; className?: string }) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp onClick={onClick} className={cn('card flex flex-col gap-1 p-4 text-left', onClick && 'transition-shadow hover:shadow-lift', className)}>
      <span className="flex items-center justify-between gap-2">
        <span className="eyebrow">{label}</span>
        {icon && <span className={cn('flex h-6 w-6 items-center justify-center rounded-md [&>svg]:h-3.5 [&>svg]:w-3.5', TONE[tone ?? 'neutral'])}>{icon}</span>}
      </span>
      <span className={cn('num text-[26px] font-semibold leading-8 tracking-tight', tone === 'danger' ? 'text-danger' : tone === 'warn' ? 'text-warn' : 'text-ink')}>{value}</span>
      {sub && <span className="text-xs text-ink-3">{sub}</span>}
    </Comp>
  );
}

/** Read-only label/value pair. */
export function Data({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="eyebrow mb-0.5">{label}</dt>
      <dd className="truncate text-base text-ink">{children ?? '—'}</dd>
    </div>
  );
}

// ── States ────────────────────────────────────────────────────────────────────

export function Skeleton({ className }: { className?: string }) { return <div className={cn('skeleton', className)} />; }
export function Spinner({ className }: { className?: string }) { return <Loader2 className={cn('h-4 w-4 animate-spin text-ink-3', className)} />; }

export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      {icon && <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-sunken text-ink-3 [&>svg]:h-5 [&>svg]:w-5">{icon}</div>}
      <p className="text-md font-semibold text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-3">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorNote({ children, onRetry, className }: { children: ReactNode; onRetry?: () => void; className?: string }) {
  return (
    <div className={cn('flex items-center justify-between gap-3 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger', className)}>
      <span>{children}</span>
      {onRetry && <button type="button" onClick={onRetry} className="shrink-0 font-semibold underline-offset-2 hover:underline">Try again</button>}
    </div>
  );
}

/** Thin progress bar, 0–100. */
export function Progress({ value, tone = 'brand', className }: { value: number; tone?: Tone; className?: string }) {
  return (
    <div className={cn('h-1 w-full overflow-hidden rounded-full bg-sunken', className)}>
      <div className={cn('h-full rounded-full transition-[width] duration-300', DOT[tone])} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}
