'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarRange, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { STAGES, goldColoursOf, stageMeta, type OrderProduct, type Stage } from '@/lib/domain';
import { Button, Input, Menu, Popover, toneClass, toneDot } from '@/components/ui';
import type { OrdersQuery, QueryPatch } from './query';

/** Stage pill that opens a menu to move the line to another stage (works by tap, so it is the phone alternative to dragging). */
export function StageMenu({ stage, onChange, className }: { stage: Stage; onChange: (s: Stage) => void; className?: string }) {
  const m = stageMeta(stage);
  return (
    <Menu align="start"
      items={STAGES.map(s => ({
        label: s.label, active: s.value === stage,
        icon: <span className={cn('h-2 w-2 shrink-0 rounded-full', toneDot(s.tone))} />,
        onSelect: () => { if (s.value !== stage) onChange(s.value); },
      }))}
      trigger={toggle => (
        <button type="button" onClick={toggle} title="Change stage" aria-label={`Stage: ${m.label}. Change stage`}
          className={cn('inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full pl-2 pr-1.5 text-2xs font-medium transition-opacity hover:opacity-80', toneClass(m.tone), className)}>
          <span className={cn('h-1.5 w-1.5 rounded-full', toneDot(m.tone))} />{m.short}<ChevronDown className="h-3 w-3 opacity-70" />
        </button>
      )} />
  );
}

/** "Yellow, Rose · 18kt" */
export function goldText(p: OrderProduct): string {
  return [goldColoursOf(p).join(', '), p.goldCarat].filter(Boolean).join(' · ');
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

export function SearchBox({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <Input className={className} type="text" inputMode="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label="Search" autoComplete="off" spellCheck={false}
      prefix={<Search />}
      suffix={value ? <button type="button" aria-label="Clear search" onClick={() => onChange('')} className="flex h-5 w-5 items-center justify-center rounded hover:bg-sunken hover:text-ink"><X className="h-3.5 w-3.5" /></button> : undefined} />
  );
}

function Range({ label, from, to, onFrom, onTo }: { label: string; from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void }) {
  return (
    <div>
      <p className="label">{label}</p>
      <div className="flex items-center gap-1.5">
        <Input size="sm" type="date" className="num min-w-0 flex-1" aria-label={`${label} from`} value={from} max={to || undefined} onChange={e => onFrom(e.target.value)} />
        <span className="text-xs text-ink-3">to</span>
        <Input size="sm" type="date" className="num min-w-0 flex-1" aria-label={`${label} to`} value={to} min={from || undefined} onChange={e => onTo(e.target.value)} />
      </div>
    </div>
  );
}

/** Order-date and delivery-date ranges, tucked into one button so the toolbar stays short. */
export function DatesFilter({ query, setQuery }: { query: OrdersQuery; setQuery: (p: QueryPatch) => void }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const n = (query.of || query.ot ? 1 : 0) + (query.df || query.dt ? 1 : 0);
  return (
    <>
      <span ref={anchor} className="inline-flex">
        <Button onClick={() => setOpen(o => !o)} icon={<CalendarRange className="h-4 w-4" />} aria-expanded={open}
          className={cn(n > 0 && 'border-brand text-brand')}>
          Dates{n > 0 && <span className="num rounded-full bg-brand px-1.5 text-2xs text-brand-on">{n}</span>}
        </Button>
      </span>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} className="w-[21rem] max-w-[calc(100vw-1rem)]">
        <div className="space-y-3 p-3">
          <Range label="Order date" from={query.of} to={query.ot} onFrom={v => setQuery({ of: v })} onTo={v => setQuery({ ot: v })} />
          <Range label="Delivery date" from={query.df} to={query.dt} onFrom={v => setQuery({ df: v })} onTo={v => setQuery({ dt: v })} />
          <div className="flex justify-between pt-0.5">
            <Button size="sm" variant="ghost" disabled={!n} onClick={() => setQuery({ of: null, ot: null, df: null, dt: null })}>Clear dates</Button>
            <Button size="sm" variant="soft" onClick={() => setOpen(false)}>Done</Button>
          </div>
        </div>
      </Popover>
    </>
  );
}

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-2', className)}>{children}</div>;
}
