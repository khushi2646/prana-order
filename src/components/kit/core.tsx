'use client';
/**
 * App kit: the small set of compositions every screen uses, built from the shadcn/ui components in `@/components/ui/*`.
 * Reach for these first (they carry the app's defaults); use a shadcn component directly when you need more of it.
 */
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import Link from 'next/link';
import { ChevronLeft, Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { Tone } from '@/lib/domain';
import { Button as UiButton } from '@/components/ui/button';
import { Input as UiInput } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Textarea as UiTextarea } from '@/components/ui/textarea';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Checkbox as UiCheckbox } from '@/components/ui/checkbox';
import { Switch as UiSwitch } from '@/components/ui/switch';
import { Badge as UiBadge } from '@/components/ui/badge';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tabs as UiTabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card as UiCard } from '@/components/ui/card';
import { Kbd as UiKbd } from '@/components/ui/kbd';
import { Skeleton as UiSkeleton } from '@/components/ui/skeleton';
import { Spinner as UiSpinner } from '@/components/ui/spinner';
import { Progress as UiProgress } from '@/components/ui/progress';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { FieldDescription, FieldError } from '@/components/ui/field';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// ── Button ────────────────────────────────────────────────────────────────────

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost' | 'soft';
type Size = 'xs' | 'sm' | 'md' | 'lg';
type UiVariant = 'default' | 'outline' | 'ghost' | 'destructive' | 'secondary';
const VARIANT: Record<Variant, { v: UiVariant; cls?: string }> = {
  primary: { v: 'default' },
  secondary: { v: 'outline' },
  ghost: { v: 'ghost', cls: 'text-ink-2' },
  soft: { v: 'secondary' },
  danger: { v: 'destructive', cls: 'bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive dark:text-background dark:hover:bg-destructive/90' },
  'danger-ghost': { v: 'ghost', cls: 'text-destructive hover:bg-destructive/10 hover:text-destructive' },
};
const SIZE = { xs: 'xs', sm: 'sm', md: 'default', lg: 'lg' } as const;
const ICON_SIZE = { xs: 'icon-xs', sm: 'icon-sm', md: 'icon', lg: 'icon-lg' } as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant; size?: Size; loading?: boolean; icon?: ReactNode; iconRight?: ReactNode; block?: boolean;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon, iconRight, block, className, children, disabled, type = 'button', ...rest }, ref) {
  return (
    <UiButton ref={ref} type={type} variant={VARIANT[variant].v} size={SIZE[size]} disabled={disabled || loading} className={cn(VARIANT[variant].cls, block && 'w-full', className)} {...rest}>
      {loading ? <Loader2 className="animate-spin" /> : icon}
      {children}
      {iconRight}
    </UiButton>
  );
});

/** Square icon-only button. Always pass `label` (shown as a tooltip and read by screen readers). */
export const IconButton = forwardRef<HTMLButtonElement, Omit<ButtonProps, 'icon' | 'iconRight' | 'block'> & { label: string }>(function IconButton(
  { variant = 'ghost', size = 'sm', label, className, children, loading, disabled, type = 'button', ...rest }, ref) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <UiButton ref={ref} type={type} aria-label={label} variant={VARIANT[variant].v} size={ICON_SIZE[size]} disabled={disabled || loading} className={cn(VARIANT[variant].cls, className)} {...rest}>
          {loading ? <Loader2 className="animate-spin" /> : children}
        </UiButton>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
});

export function LinkButton({ href, variant = 'secondary', size = 'md', icon, className, children, ...rest }:
  { href: string; variant?: Variant; size?: Size; icon?: ReactNode; className?: string; children?: ReactNode; target?: string; rel?: string; onMouseEnter?: () => void }) {
  return (
    <UiButton asChild variant={VARIANT[variant].v} size={SIZE[size]} className={cn(VARIANT[variant].cls, className)}>
      <Link href={href} {...rest}>{icon}{children}</Link>
    </UiButton>
  );
}

// ── Form controls ─────────────────────────────────────────────────────────────

type CtlSize = 'sm' | 'md' | 'lg';
/** Height classes for the three control sizes. */
export const CTL: Record<CtlSize, string> = { sm: 'h-7 rounded-md px-2', md: 'h-8', lg: 'h-9' };
export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'prefix'> {
  size?: CtlSize; invalid?: boolean; prefix?: ReactNode; suffix?: ReactNode;
}
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ size = 'md', invalid, prefix, suffix, className, ...rest }, ref) {
  if (!prefix && !suffix) return <UiInput ref={ref} aria-invalid={invalid || undefined} className={cn(CTL[size], className)} {...rest} />;
  return (
    <InputGroup className={cn(size === 'sm' ? 'h-7 rounded-md' : size === 'lg' ? 'h-9' : 'h-8', className)}>
      {prefix && <InputGroupAddon className="text-muted-foreground">{prefix}</InputGroupAddon>}
      <InputGroupInput ref={ref} aria-invalid={invalid || undefined} {...rest} />
      {suffix && <InputGroupAddon align="inline-end" className="text-muted-foreground">{suffix}</InputGroupAddon>}
    </InputGroup>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(function Textarea({ invalid, className, rows = 3, ...rest }, ref) {
  return <UiTextarea ref={ref} rows={rows} aria-invalid={invalid || undefined} className={cn('min-h-0 resize-y', className)} {...rest} />;
});

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> { size?: CtlSize; invalid?: boolean; placeholder?: string; options?: (string | { value: string; label: string })[]; ref?: React.Ref<HTMLSelectElement> }
/** The platform select (best on phones and with the keyboard), in shadcn's NativeSelect. */
export function Select({ size = 'md', invalid, className, placeholder, options, children, ...rest }: SelectProps) {
  return (
    <NativeSelect size={size === 'sm' ? 'sm' : 'default'} aria-invalid={invalid || undefined} className={cn('w-full', rest.value === '' && '[&>select]:text-muted-foreground', className)} {...rest}>
      {placeholder != null && <NativeSelectOption value="">{placeholder}</NativeSelectOption>}
      {options?.map(o => typeof o === 'string' ? <NativeSelectOption key={o} value={o}>{o}</NativeSelectOption> : <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>)}
      {children}
    </NativeSelect>
  );
}

/** Label + control + optional hint / error. The whole block is a <label>, so a click on the caption focuses the control. */
/** Pass `group` when the content is a set of buttons (chips, toggle group) so clicking the caption does not press the first one. */
export function Field({ label, hint, error, required, className, children, action, group }:
  { label?: ReactNode; hint?: ReactNode; error?: ReactNode; required?: boolean; className?: string; children: ReactNode; action?: ReactNode; group?: boolean }) {
  const Wrap = group ? 'div' : 'label';
  return (
    <Wrap className={cn('block', className)}>
      {(label || action) && (
        <span className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-xs leading-none font-medium text-ink-2">{label}{required && <span className="ml-0.5 text-destructive">*</span>}</span>
          {action}
        </span>
      )}
      {children}
      {error ? <FieldError className="mt-1 text-xs">{error}</FieldError> : hint ? <FieldDescription className="mt-1 text-xs">{hint}</FieldDescription> : null}
    </Wrap>
  );
}

export function Checkbox({ checked, onChange, label, className, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; className?: string; disabled?: boolean }) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2 text-sm text-foreground select-none', disabled && 'cursor-not-allowed opacity-50', className)}>
      <UiCheckbox checked={checked} disabled={disabled} onCheckedChange={v => onChange(v === true)} />
      {label}
    </label>
  );
}

export function Switch({ checked, onChange, label, className, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; className?: string; disabled?: boolean }) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2 text-sm text-foreground select-none', disabled && 'cursor-not-allowed opacity-50', className)}>
      <UiSwitch checked={checked} disabled={disabled} onCheckedChange={onChange} />
      {label}
    </label>
  );
}

// ── Badges ────────────────────────────────────────────────────────────────────

const TONE: Record<Tone, string> = {
  neutral: 'bg-muted text-ink-2', brand: 'bg-secondary text-foreground', gold: 'bg-gold-soft text-gold', ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn', danger: 'bg-danger-soft text-danger', info: 'bg-info-soft text-info', violet: 'bg-violet-soft text-violet',
};
const DOT: Record<Tone, string> = { neutral: 'bg-ink-3', brand: 'bg-foreground', gold: 'bg-gold', ok: 'bg-ok', warn: 'bg-warn', danger: 'bg-danger', info: 'bg-info', violet: 'bg-violet' };
export const toneClass = (t: Tone) => TONE[t];
export const toneDot = (t: Tone) => DOT[t];

export function Badge({ tone = 'neutral', dot, size = 'sm', className, children }: { tone?: Tone; dot?: boolean; size?: 'sm' | 'md'; className?: string; children: ReactNode }) {
  return (
    <UiBadge variant="secondary" className={cn(size === 'sm' ? 'h-5 text-2xs' : 'h-6 px-2.5 text-xs', TONE[tone], className)}>
      {dot && <span className={cn('size-1.5 rounded-full', DOT[tone])} />}
      {children}
    </UiBadge>
  );
}

/** Toggleable filter pill (a shadcn Toggle). */
export function Chip({ active, onClick, children, count, className }: { active?: boolean; onClick?: () => void; children: ReactNode; count?: number; className?: string }) {
  return (
    <Toggle variant="outline" size="sm" pressed={!!active} onPressedChange={() => onClick?.()}
      className={cn('shrink-0 gap-1.5 text-sm text-ink-2 aria-pressed:border-primary aria-pressed:bg-primary! aria-pressed:text-primary-foreground!', className)}>
      {children}
      {count != null && <span className="num text-2xs opacity-70">{count}</span>}
    </Toggle>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <UiKbd className={className}>{children}</UiKbd>;
}

/** Hover/focus hint: `<Tip label="Duplicate"><button …/></Tip>`. */
export function Tip({ label, children, side = 'top' }: { label: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  if (!label) return <>{children}</>;
  return <Tooltip><TooltipTrigger asChild>{children}</TooltipTrigger><TooltipContent side={side}>{label}</TooltipContent></Tooltip>;
}

// ── Layout ────────────────────────────────────────────────────────────────────

/** A flat panel (shadcn Card without its default spacing). For header/content/footer structure use Card* from `@/components/ui/card`. */
export function Card({ className, children, pad = true, ...rest }: { className?: string; children: ReactNode; pad?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return <UiCard className={cn('block gap-0 rounded-lg py-0 shadow-none ring-0 border border-border', pad && 'p-4', className)} {...rest}>{children}</UiCard>;
}

export function SectionTitle({ children, action, className, count }: { children: ReactNode; action?: ReactNode; className?: string; count?: number }) {
  return (
    <div className={cn('mb-2.5 flex items-center justify-between gap-3', className)}>
      <h2 className="flex items-baseline gap-2 text-sm font-semibold text-foreground">{children}{count != null && <span className="num text-xs font-normal text-muted-foreground">{count}</span>}</h2>
      {action}
    </div>
  );
}

/** Standard page frame: slim sticky bar (back link, title, actions, tabs) + padded content. */
export function Page({ title, subtitle, back, actions, tabs, children, width = 'wide', className }:
  { title: ReactNode; subtitle?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; tabs?: ReactNode; children: ReactNode; width?: 'narrow' | 'default' | 'wide' | 'full'; className?: string }) {
  const max = { narrow: 'max-w-3xl', default: 'max-w-5xl', wide: 'max-w-[1480px]', full: 'max-w-none' }[width];
  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur-md">
        <div className={cn('mx-auto px-4 md:px-6', max)}>
          <div className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-2 py-2">
            <div className="flex min-w-[11rem] flex-1 items-baseline gap-x-2.5 overflow-hidden">
              {back && (
                <Link href={back.href} className="-ml-1 flex shrink-0 items-center gap-0.5 self-center rounded-md px-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
                  <ChevronLeft className="size-3.5" />{back.label}
                </Link>
              )}
              <h1 className="truncate text-[15px] leading-6 font-semibold tracking-[-0.01em] text-foreground">{title}</h1>
              {subtitle && <p className="hidden min-w-0 truncate text-sm text-muted-foreground sm:block">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
          {tabs}
        </div>
      </header>
      <div className={cn('mx-auto px-4 py-4 md:px-6 md:py-5', max, className)}>{children}</div>
    </div>
  );
}

/** Underlined tabs (shadcn Tabs, line variant), usually passed to <Page tabs>. The panels are rendered by the page. */
export function Tabs<T extends string>({ value, onChange, tabs, className }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode; count?: number; icon?: ReactNode }[]; className?: string }) {
  return (
    <UiTabs value={value} onValueChange={v => onChange(v as T)} className={cn('gap-0', className)}>
      <TabsList variant="line" className="h-9 w-full justify-start gap-3 overflow-x-auto p-0">
        {tabs.map(t => (
          <TabsTrigger key={t.value} value={t.value} className="h-9 flex-none px-0.5 text-sm after:bottom-0! [&>svg]:size-3.5">
            {t.icon}{t.label}
            {t.count != null && <span className="num text-xs font-normal text-muted-foreground">{t.count}</span>}
          </TabsTrigger>
        ))}
      </TabsList>
    </UiTabs>
  );
}

/** Segmented switch for 2–5 options (shadcn ToggleGroup, single). */
/** Radix treats '' as "nothing selected", so an option whose value is '' (an "All" choice) travels under this stand-in. */
const EMPTY = '__all__';
export function Segmented<T extends string>({ value, onChange, options, size = 'md', className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; icon?: ReactNode }[]; size?: 'sm' | 'md'; className?: string }) {
  return (
    <ToggleGroup type="single" variant="outline" spacing={0} size={size === 'sm' ? 'sm' : 'default'} value={value === '' ? EMPTY : value} onValueChange={v => { if (v) onChange((v === EMPTY ? '' : v) as T); }} className={cn('shrink-0', className)}>
      {options.map(o => (
        <ToggleGroupItem key={o.value} value={o.value === '' ? EMPTY : o.value} className={cn('gap-1.5 text-ink-2 aria-pressed:bg-muted aria-pressed:text-foreground', size === 'sm' ? 'h-6 px-2 text-xs' : 'px-2.5 text-sm')}>
          {o.icon}{o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function Stat({ label, value, sub, tone, icon, onClick, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: Tone; icon?: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <Card onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} className={cn('flex flex-col gap-0.5 px-4 py-3 text-left', onClick && 'cursor-pointer transition-colors hover:bg-muted/50', className)}>
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground [&>svg]:size-3.5">{icon}{label}</span>
      <span className={cn('num text-2xl leading-8 font-semibold tracking-tight', tone === 'danger' ? 'text-danger' : tone === 'warn' ? 'text-warn' : 'text-foreground')}>{value}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </Card>
  );
}

/** Read-only label/value pair. */
export function Data({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="mb-0.5 text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm text-foreground">{children ?? '—'}</dd>
    </div>
  );
}

// ── States ────────────────────────────────────────────────────────────────────

export function Skeleton({ className }: { className?: string }) { return <UiSkeleton className={className} />; }
export function Spinner({ className }: { className?: string }) { return <UiSpinner className={cn('text-muted-foreground', className)} />; }

export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <Empty className={cn('border-0 px-6 py-12', className)}>
      <EmptyHeader>
        {icon && <EmptyMedia variant="icon">{icon}</EmptyMedia>}
        <EmptyTitle className="text-sm">{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

export function ErrorNote({ children, onRetry, className }: { children: ReactNode; onRetry?: () => void; className?: string }) {
  return (
    <Alert variant="destructive" className={className}>
      <AlertDescription className="text-destructive">{children}</AlertDescription>
      {onRetry && <AlertAction><UiButton variant="ghost" size="xs" onClick={onRetry}>Try again</UiButton></AlertAction>}
    </Alert>
  );
}

/** Thin progress bar, 0–100. */
export function Progress({ value, tone = 'brand', className }: { value: number; tone?: Tone; className?: string }) {
  return <UiProgress value={Math.max(0, Math.min(100, value))} className={cn('h-1', tone !== 'brand' && TONE_BAR[tone], className)} />;
}
const TONE_BAR: Record<Tone, string> = {
  neutral: '[&>*]:bg-ink-3', brand: '', gold: '[&>*]:bg-gold', ok: '[&>*]:bg-ok', warn: '[&>*]:bg-warn', danger: '[&>*]:bg-danger', info: '[&>*]:bg-info', violet: '[&>*]:bg-violet',
};
