'use client';
import { useEffect, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { CalendarRange, Check, ChevronDown, ChevronRight, Flame, Search, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { STAGES, activeProducts, daysFromToday, fmtDateShort, goldColoursOf, isOrderClosed, orderProgress, stageMeta, type Order, type OrderProduct, type Stage } from '@/lib/domain';
import { Button, IconButton, Input, Menu, toneClass, toneDot } from '@/components/kit';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Thumb, dueText } from '@/components/domain';
import { nextStage, type Line, type OrdersQuery, type QueryPatch } from './query';

// ── Small hooks ───────────────────────────────────────────────────────────────

/** True while the CSS media query matches (false on the server). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    cb => { const m = window.matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Search field that filters as you type and writes to the URL a moment later. */
export function useSearchText(urlValue: string, write: (v: string) => void): [string, (v: string) => void] {
  const [text, setText] = useState(urlValue);
  const [sent, setSent] = useState(urlValue);
  const [seen, setSeen] = useState(urlValue);
  if (urlValue !== seen) { setSeen(urlValue); if (urlValue !== sent) { setText(urlValue); setSent(urlValue); } }
  useEffect(() => {
    if (text === sent) return;
    const t = setTimeout(() => { setSent(text); write(text); }, 250);
    return () => clearTimeout(t);
  }, [text, sent, write]);
  return [text, setText];
}

// ── Dense table cells (shadcn Table with the app's row density) ───────────────

export function Th({ className, ...rest }: ComponentProps<typeof TableHead>) {
  return <TableHead className={cn('h-9 px-3 text-xs font-medium text-muted-foreground', className)} {...rest} />;
}
export function Td({ className, ...rest }: ComponentProps<typeof TableCell>) {
  return <TableCell className={cn('h-10 px-3 py-1.5 whitespace-normal', className)} {...rest} />;
}
/** A heading row inside a table body (due bucket, stage, order). */
export function GroupRow({ colSpan, children, ...rest }: { colSpan: number; children: ReactNode } & ComponentProps<typeof TableRow>) {
  return (
    <TableRow className="pointer-events-none bg-muted/50 hover:bg-muted/50" {...rest}>
      <TableCell colSpan={colSpan} className="h-7 px-3 py-0">{children}</TableCell>
    </TableRow>
  );
}

// ── Toolbar pieces ────────────────────────────────────────────────────────────

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center', className)}>{children}</div>;
}
/** Wraps the tab strip and the filter buttons: one sideways-scrolling row on a phone, part of the toolbar row from tablet up. */
export function ToolbarRow({ children }: { children: ReactNode }) {
  return <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 py-0.5 sm:contents">{children}</div>;
}
export function ToolbarSide({ children }: { children: ReactNode }) {
  return <div className="flex shrink-0 items-center gap-1.5 border-l pl-2 sm:ml-auto sm:border-l-0 sm:pl-0">{children}</div>;
}

export function SearchBox({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <Input size="sm" className={className} type="text" inputMode="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label="Search" autoComplete="off" spellCheck={false}
      onKeyDown={e => { if (e.key === 'Escape' && value) { e.stopPropagation(); onChange(''); } }}
      prefix={<Search />}
      suffix={value ? <Button variant="ghost" size="xs" aria-label="Clear search" onClick={() => onChange('')} className="size-5 p-0"><X className="size-3.5" /></Button> : undefined} />
  );
}

export interface Pill { key: string; label: ReactNode; count?: number; active: boolean; onClick: () => void; alert?: 'danger' | 'warn'; dot?: string }
/** Quiet tab strip with counts (a single-choice ToggleGroup). Scrolls sideways on a phone. */
export function PillTabs({ items, label, className }: { items: Pill[]; label: string; className?: string }) {
  const current = items.find(p => p.active)?.key ?? '';
  return (
    <ToggleGroup type="single" size="sm" spacing={0.5} aria-label={label} value={current} className={cn('shrink-0 sm:min-w-0 sm:shrink sm:overflow-x-auto', className)}
      // Pressing the active pill comes through as '' (Radix switches it off): hand it to that pill, which decides what it means.
      onValueChange={v => items.find(p => p.key === (v || current))?.onClick()}>
      {items.map(p => (
        <ToggleGroupItem key={p.key} value={p.key} data-pill={p.key}
          className="h-7 shrink-0 gap-1.5 px-2 text-sm text-muted-foreground data-[state=on]:bg-muted data-[state=on]:text-foreground data-[state=on]:ring-1 data-[state=on]:ring-border data-[state=on]:ring-inset">
          {p.dot && <span className={cn('size-1.5 rounded-full', p.dot)} />}
          {p.label}
          {p.count != null && <span className={cn('num text-xs font-normal', p.count > 0 && p.alert === 'danger' ? 'font-medium text-danger' : p.count > 0 && p.alert === 'warn' ? 'font-medium text-warn' : 'text-muted-foreground')}>{p.count}</span>}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Toolbar button that opens a short list of choices. Shows the choice when it is not the default. */
export function FilterMenu<T extends string>({ label, value, options, onChange, icon, defaultValue, alwaysShowValue }:
  { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; icon?: ReactNode; defaultValue?: T; alwaysShowValue?: boolean }) {
  const current = options.find(o => o.value === value);
  const changed = defaultValue !== undefined && value !== defaultValue;
  return (
    <Menu align="start"
      items={options.map(o => ({ label: o.label, active: o.value === value, onSelect: () => onChange(o.value) }))}
      trigger={(_toggle, open) => (
        <Button size="sm" aria-expanded={open} aria-label={`${label}: ${current?.label ?? ''}`} icon={icon} data-filter={label}
          iconRight={<ChevronDown className="size-3.5 text-muted-foreground" />} className={cn('font-normal', changed && 'border-ink-3 bg-muted')}>
          {alwaysShowValue ? <span className={cn(changed && 'font-medium')}>{current?.label}</span> : changed ? <span className="font-medium">{current?.label}</span> : label}
        </Button>
      )} />
  );
}

export function ToggleButton({ active, onClick, children, icon, label }: { active: boolean; onClick: () => void; children?: ReactNode; icon?: ReactNode; label?: string }) {
  return (
    <Toggle variant="outline" size="sm" pressed={active} onPressedChange={onClick} aria-label={label} title={label}
      className="shrink-0 gap-1.5 text-sm font-normal text-foreground data-[state=on]:border-ink-3 data-[state=on]:font-medium">
      {icon}{children}{active && <Check className="size-3.5" />}
    </Toggle>
  );
}

function Range({ label, from, to, onFrom, onTo }: { label: string; from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-xs leading-none font-medium text-ink-2">{label}</p>
      <div className="flex items-center gap-1.5">
        <Input size="sm" type="date" className="num min-w-0 flex-1" aria-label={`${label} from`} value={from} max={to || undefined} onChange={e => onFrom(e.target.value)} />
        <span className="text-xs text-muted-foreground">to</span>
        <Input size="sm" type="date" className="num min-w-0 flex-1" aria-label={`${label} to`} value={to} min={from || undefined} onChange={e => onTo(e.target.value)} />
      </div>
    </div>
  );
}

/** Order-date and delivery-date ranges, tucked into one button so the toolbar stays short. */
export function DatesFilter({ query, setQuery }: { query: OrdersQuery; setQuery: (p: QueryPatch) => void }) {
  const [open, setOpen] = useState(false);
  const n = (query.of || query.ot ? 1 : 0) + (query.df || query.dt ? 1 : 0);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" icon={<CalendarRange className="size-3.5 text-muted-foreground" />} data-filter="Dates" className={cn('font-normal', n > 0 && 'border-ink-3 bg-muted font-medium')}>
          Dates{n > 0 && <span className="num rounded-sm bg-primary px-1 text-2xs text-primary-foreground">{n}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[21rem] max-w-[calc(100vw-1rem)] gap-0 space-y-3 p-3">
        <Range label="Order date" from={query.of} to={query.ot} onFrom={v => setQuery({ of: v })} onTo={v => setQuery({ ot: v })} />
        <Range label="Delivery date" from={query.df} to={query.dt} onFrom={v => setQuery({ df: v })} onTo={v => setQuery({ dt: v })} />
        <div className="flex justify-between pt-0.5">
          <Button size="sm" variant="ghost" disabled={!n} onClick={() => setQuery({ of: null, ot: null, df: null, dt: null })}>Clear dates</Button>
          <Button size="sm" variant="soft" onClick={() => setOpen(false)}>Done</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ── Stage controls ────────────────────────────────────────────────────────────

/** Stage pill that opens a menu to move the line to another stage (works by tap, so it is the phone alternative to dragging). */
export function StageMenu({ stage, onChange, className }: { stage: Stage; onChange: (s: Stage) => void; className?: string }) {
  const m = stageMeta(stage);
  return (
    <Menu align="start"
      items={STAGES.map(s => ({
        label: s.label, active: s.value === stage,
        icon: <span className={cn('size-2 shrink-0 rounded-full', toneDot(s.tone))} />,
        onSelect: () => { if (s.value !== stage) onChange(s.value); },
      }))}
      trigger={() => (
        <Button variant="soft" size="xs" title="Change stage" aria-label={`Stage: ${m.label}. Change stage`} data-stage-menu
          className={cn('gap-1.5 pr-1.5 pl-2 hover:opacity-80', toneClass(m.tone), className)}>
          <span className={cn('size-1.5 rounded-full', toneDot(m.tone))} />{m.short}<ChevronDown className="size-3 opacity-70" />
        </Button>
      )} />
  );
}

/** One click to the next stage. Hidden once the line is received. */
export function AdvanceButton({ stage, onChange, className }: { stage: Stage; onChange: (s: Stage) => void; className?: string }) {
  const next = nextStage(stage);
  if (!next) return null;
  return (
    <IconButton size="xs" label={`Move to ${next.label}`} data-advance className={cn('shrink-0 text-muted-foreground', className)}
      onClick={e => { e.stopPropagation(); onChange(next.value); }}>
      <ChevronRight className="size-4" />
    </IconButton>
  );
}

const STRIP_LABEL: Record<Stage, string> = { cad: 'CAD', diamond_procurement: 'Proc', assorting: 'Asrt', manufacturing: 'Mfg', order_received: 'Rcvd' };

/** Column heading for StageStrip: one short label per stage, lined up over the cells. */
export function StageStripHead() {
  return (
    <span className="flex gap-0.5" aria-label="Products at each stage">
      {STAGES.map(s => <span key={s.value} title={s.label} className="w-7 text-center text-[10px] leading-4 font-medium text-muted-foreground">{STRIP_LABEL[s.value]}</span>)}
    </span>
  );
}

/** Where an order's products are: five cells (CAD → Received), each with the number of products at that stage. */
export function StageStrip({ order, labels, className }: { order: Order; labels?: boolean; className?: string }) {
  const live = activeProducts(order.products);
  return (
    <span className={cn('flex gap-0.5', className)} role="img" aria-label={STAGES.map(s => `${s.label} ${live.filter(p => p.stage === s.value).length}`).join(', ')}>
      {STAGES.map(s => {
        const n = live.filter(p => p.stage === s.value).length;
        return (
          <span key={s.value} title={`${s.label}: ${n}`} className={cn('flex flex-col items-center gap-0.5', labels ? 'flex-1' : 'w-7')}>
            <span className={cn('num flex h-5 w-full items-center justify-center rounded-sm text-2xs font-semibold', n > 0 ? toneClass(s.tone) : 'text-transparent ring-1 ring-border ring-inset')}>{n || 0}</span>
            {labels && <span className="text-[10px] leading-3 text-muted-foreground">{STRIP_LABEL[s.value]}</span>}
          </span>
        );
      })}
    </span>
  );
}

/** Dots with stage names, for narrow rows. */
export function StageDots({ order, className }: { order: Order; className?: string }) {
  const live = activeProducts(order.products);
  if (!live.length) return <span className={cn('text-xs text-muted-foreground', className)}>No products yet</span>;
  return (
    <span className={cn('flex min-w-0 items-center gap-2 overflow-hidden text-xs text-muted-foreground', className)}>
      {STAGES.map(s => ({ s, n: live.filter(p => p.stage === s.value).length })).filter(x => x.n > 0).map(({ s, n }) => (
        <span key={s.value} className="flex shrink-0 items-center gap-1"><span className={cn('size-1.5 rounded-full', toneDot(s.tone))} />{s.short}{live.length > 1 && <span className="num">×{n}</span>}</span>
      ))}
      <span className="num shrink-0">{orderProgress(order)}%</span>
    </span>
  );
}

// ── Row pieces ────────────────────────────────────────────────────────────────

/** "Yellow, Rose · 18kt" */
export function goldText(p: OrderProduct): string {
  return [goldColoursOf(p).join(', '), p.goldCarat].filter(Boolean).join(' · ');
}

/** Overlapping product images of an order. */
export function ThumbStack({ lines, max = 3, className, box = 'size-8' }: { lines: Line[]; max?: number; className?: string; box?: string }) {
  if (!lines.length) return <span className={cn('flex shrink-0 items-center justify-center rounded-md border border-dashed border-line-strong text-2xs text-muted-foreground', box, className)}>0</span>;
  const shown = lines.length > max ? lines.slice(0, max - 1) : lines;
  const more = lines.length - shown.length;
  return (
    <span className={cn('flex shrink-0 -space-x-2', className)}>
      {shown.map(l => <Thumb key={l.key} src={l.image} size={64} className={cn('rounded-md border ring-2 ring-card', box)} />)}
      {more > 0 && <span className={cn('num flex items-center justify-center rounded-md border bg-muted text-2xs font-medium text-ink-2 ring-2 ring-card', box)}>+{more}</span>}
    </span>
  );
}

const dayMonth = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const tone = (o: Order) => { const d = isOrderClosed(o) ? null : dueText(o.deliveryDate); return d?.late ? 'text-danger' : d?.today ? 'text-warn' : ''; };

/** Delivery date over days left / overdue (red) / due today (amber). */
export function DueCell({ order, align = 'left', className }: { order: Order; align?: 'left' | 'right'; className?: string }) {
  if (!order.deliveryDate) return <span className={cn('block text-xs whitespace-nowrap text-muted-foreground', align === 'right' && 'text-right', className)}>No date</span>;
  const d = isOrderClosed(order) ? null : dueText(order.deliveryDate);
  return (
    <span className={cn('block leading-4 whitespace-nowrap', align === 'right' && 'text-right', className)}>
      <span className="num block text-sm text-foreground">{fmtDateShort(order.deliveryDate)}</span>
      <span className={cn('num block text-xs', tone(order) ? `font-medium ${tone(order)}` : 'text-muted-foreground')}>{d ? d.text : 'Closed'}</span>
    </span>
  );
}

/** One line: "14 Dec · 8 days overdue". The year is left out; the day count says how far it is. */
export function DueInline({ order, className }: { order: Order; className?: string }) {
  if (!order.deliveryDate) return <span className={cn('truncate text-xs text-muted-foreground', className)}>No delivery date</span>;
  const d = isOrderClosed(order) ? null : dueText(order.deliveryDate);
  const n = daysFromToday(order.deliveryDate);
  return (
    <span className={cn('num truncate text-xs', tone(order) ? `font-semibold ${tone(order)}` : 'text-ink-2', className)} title={fmtDateShort(order.deliveryDate)}>
      {n != null && Math.abs(n) < 300 ? dayMonth.format(new Date(order.deliveryDate)) : fmtDateShort(order.deliveryDate)}{d && <> · {d.text}</>}
    </span>
  );
}

/** Flame that shows and switches the urgent flag. Quiet until hovered when the order is not urgent. */
export function UrgentToggle({ order, onToggle, quiet = true, className }: { order: Order; onToggle: () => void; quiet?: boolean; className?: string }) {
  const label = order.isUrgent ? 'Urgent. Click to mark not urgent' : 'Mark urgent';
  return (
    <Toggle size="sm" pressed={order.isUrgent} onPressedChange={onToggle} onClick={e => e.stopPropagation()} title={label} aria-label={`${order.orderId}: ${label}`} data-urgent={order.isUrgent ? '1' : '0'}
      className={cn('size-5 min-w-5 shrink-0 rounded-sm p-0 data-[state=on]:bg-transparent',
        order.isUrgent ? 'text-danger hover:bg-danger-soft hover:text-danger' : cn('text-muted-foreground hover:text-danger', quiet && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'), className)}>
      <Flame className={cn('size-3.5', order.isUrgent && 'fill-danger/25')} />
    </Toggle>
  );
}
