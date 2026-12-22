'use client';
import { Fragment, useMemo, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, Diff } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button, Card } from '@/components/kit';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, keys, mutate, prefetchOrder, refresh, useGauge, useOrders } from '@/lib/client';
import { canonSize, fmtDate, fmtNum, lookupGaugeBySize, relDay, type GaugeHit, type LedgerData, type LedgerEntry, type StockGroup } from '@/lib/domain';

export type EntryType = LedgerEntry['type'];
export type ListField = 'shapes' | 'colours' | 'sizes';
export type Patch = Record<string, string | null>;

/** The form the server stores: upper-case shape and colour, canonical size. */
export function canonEntry(e: LedgerEntry): LedgerEntry {
  const shape = (e.shape || '').trim().toUpperCase();
  return { ...e, shape, size: canonSize(shape, e.size), colour: (e.colour || '').trim().toUpperCase() || 'WHITE' };
}
export const sizeOf = (e: Pick<LedgerEntry, 'shape' | 'size'>) => canonSize(e.shape, e.size);
export const colourOf = (e: Pick<LedgerEntry, 'colour'>) => (e.colour || '').toUpperCase() || 'WHITE';
/** Same text as `stockKey`, built from an already tidy stock row. Used in the URL (`?stone=`) and in `data-stock`. */
export const stoneId = (g: Pick<StockGroup, 'shape' | 'size' | 'colour'>) => `${g.shape}|${g.size}|${g.colour || 'WHITE'}`;

/** Newest first: by date, then by when it was typed in. */
export const byNewest = (a: LedgerEntry, b: LedgerEntry) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.id - a.id);

/** In / out / net for a set of entries. A correction counts as in when positive and out when negative. */
export function totalsOf(entries: LedgerEntry[]) {
  let inPcs = 0, inCt = 0, outPcs = 0, outCt = 0;
  for (const e of entries) {
    const p = e.pieces || 0, c = e.carats || 0;
    if (e.type === 'IN') { inPcs += p; inCt += c; }
    else if (e.type === 'OUT') { outPcs += p; outCt += c; }
    else if (e.type === 'CORRECTION') { if (p >= 0) inPcs += p; else outPcs += -p; if (c >= 0) inCt += c; else outCt += -c; }
  }
  return { inPcs, outPcs, inCt, outCt, netPcs: inPcs - outPcs, netCt: inCt - outCt };
}
export const ct = (n: number) => n.toFixed(3);
/** How an entry moves stock: +pieces for IN, −pieces for OUT, the signed number for a correction. */
export const signedPcs = (e: Pick<LedgerEntry, 'type' | 'pieces'>) => (e.type === 'OUT' ? -(e.pieces || 0) : e.pieces || 0);
export const signedCt = (e: Pick<LedgerEntry, 'type' | 'carats'>) => (e.type === 'OUT' ? -(e.carats || 0) : e.carats || 0);
export const sign = (n: number, text: string) => (n > 0 ? `+${text}` : n < 0 ? `−${text}` : text);

// ── Stock state ───────────────────────────────────────────────────────────────

export type StockState = 'negative' | 'zero' | 'low' | 'ok';
/** A size counts as low when 15% or less of everything ever received is left. */
export const LOW_SHARE = 0.15;
export function stockState(g: StockGroup): StockState {
  if (g.netPcs < 0) return 'negative';
  if (g.netPcs === 0) return 'zero';
  return g.inPcs > 0 && g.netPcs / g.inPcs <= LOW_SHARE ? 'low' : 'ok';
}
export const STATE_LABEL: Record<StockState, string> = { negative: 'Below zero', zero: 'None left', low: 'Low', ok: 'In stock' };

// ── Value from gauge rates ────────────────────────────────────────────────────

export interface StoneValue { amount: number; rate: number; exact: boolean }
/** Gauge lookups for stock rows, remembered per shape + size. Value = carats in stock × the gauge rate per carat. */
export function useValuer() {
  const { data: gauge } = useGauge();
  return useMemo(() => {
    const cache = new Map<string, GaugeHit | null>();
    const hit = (shape: string, size: string) => {
      const k = `${shape}|${size}`;
      if (!cache.has(k)) cache.set(k, lookupGaugeBySize(gauge, shape, size));
      return cache.get(k) ?? null;
    };
    const value = (g: Pick<StockGroup, 'shape' | 'size' | 'netCt'>): StoneValue | null => {
      const h = hit(g.shape, g.size);
      return h?.avgRatePerCt != null ? { amount: Math.max(0, g.netCt) * h.avgRatePerCt, rate: h.avgRatePerCt, exact: h.isExact } : null;
    };
    /** Total value of a list, and how many sizes with stock have no rate to value them with. */
    const total = (list: StockGroup[]) => {
      let amount = 0, unpriced = 0;
      for (const g of list) { const v = value(g); if (v) amount += v.amount; else if (g.netPcs > 0) unpriced++; }
      return { amount, unpriced };
    };
    return { hit, value, total, ready: !!gauge };
  }, [gauge]);
}
/** ₹ in short form for tight columns: ₹1.24 L, ₹3.1 Cr. Full figure below one lakh. */
export function inr(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

// ── Writes ────────────────────────────────────────────────────────────────────

let lastId = 0;
/** Entry ids are the time the entry was typed in (unchanged from the old app), kept unique within this tab. */
export function newEntryId() { lastId = Math.max(Date.now(), lastId + 1); return lastId; }

/** Re-read the ledger from the server. */
function reload() { return refresh(keys.ledger); }
const patch = (fn: (d: LedgerData) => LedgerData) => mutate<LedgerData>(keys.ledger, d => (d ? fn(d) : d), { revalidate: false });
/** Change the cached ledger straight away, call the server, then confirm with a fresh copy (or roll back on failure). */
async function run<T>(optimistic: (d: LedgerData) => LedgerData, call: () => Promise<T>): Promise<T> {
  void patch(optimistic);
  try { const res = await call(); void reload(); return res; } catch (e) { await reload(); throw e; }
}

export const ledgerActions = {
  reload,
  add: (entry: LedgerEntry) => { const e = canonEntry(entry); return run(d => ({ ...d, entries: [...d.entries.filter(x => x.id !== e.id), e] }), () => api('/api/ledger', { method: 'POST', body: { entry: e } })).then(() => e); },
  remove: (id: number) => run(d => ({ ...d, entries: d.entries.filter(x => x.id !== id) }), () => api('/api/ledger/delete', { method: 'DELETE', body: { id } })),
  setList: (field: ListField, action: 'add' | 'remove', value: string) =>
    run(d => ({ ...d, [field]: action === 'add' ? [...new Set([...(d[field] ?? []), value])] : (d[field] ?? []).filter(v => v !== value) }),
      () => api('/api/ledger/settings', { method: 'POST', body: { field, action, value } })),
  removeAll: (password: string) => api('/api/ledger/all', { method: 'DELETE', body: { password } }).then(() => { void patch(d => ({ ...d, entries: [] })); void reload(); }),
};

// ── Small pieces shared by the ledger tabs ────────────────────────────────────

/** Classes that keep shadcn Table cells at the app's density: 36px header, 40px rows, 12px side padding. */
export const TH = 'h-9 px-3 text-xs font-medium text-ink-3';
export const TD = 'h-10 px-3 py-1.5';
export const R = 'text-right tabular-nums';
/** 44px panel header: title, a quiet note, and anything on the right. */
export function PanelHead({ title, note, children, className }: { title: ReactNode; note?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-h-11 items-center justify-between gap-3 border-b border-line px-4', className)}>
      <h2 className="flex min-w-0 items-baseline gap-2 text-sm font-semibold text-ink"><span className="shrink-0">{title}</span>{note != null && <span className="num truncate text-xs font-normal text-ink-3">{note}</span>}</h2>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}
/** Small quiet link on the right of a panel header: `<Button variant="ghost" size="xs" className={headLink}>`. */
export const headLink = '-mr-2 gap-0.5 text-xs font-medium text-ink-3 hover:text-ink';
/** Makes a kit Button read as inline text that underlines on hover (a stone name that opens its history). */
export const linkBtn = 'h-auto min-w-0 justify-start rounded-sm border-0 p-0 text-left text-sm font-normal text-inherit hover:bg-transparent hover:underline hover:decoration-line-strong hover:underline-offset-2 dark:hover:bg-transparent';

/** Numbers across the top of a tab, in one hairline-divided panel (same pattern as the home screen). */
export function Kpis({ items, className }: { items: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; tone?: 'danger' | 'warn'; onClick?: () => void }[]; className?: string }) {
  const cols = { 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5', 6: 'lg:grid-cols-6' }[items.length] ?? 'lg:grid-cols-4';
  return (
    <Card pad={false} className={cn('grid grid-cols-2 overflow-hidden sm:grid-cols-3', cols, className)}>
      {items.map(k => {
        const Comp = k.onClick ? 'button' : 'div';
        return (
          <Comp key={k.label} type={k.onClick ? 'button' : undefined} onClick={k.onClick} className={cn('-mb-px -mr-px min-w-0 border-b border-r border-line px-4 py-3 text-left', k.onClick && 'transition-colors hover:bg-sunken/60')}>
            <p className="truncate text-xs font-medium text-ink-3">{k.label}</p>
            <p className={cn('num truncate text-[22px] font-semibold leading-8 tracking-tight', k.tone === 'danger' ? 'text-danger' : k.tone === 'warn' ? 'text-warn' : 'text-ink')}>
              {k.value}{k.unit && <span className="ml-1 text-xs font-normal tracking-normal text-ink-3">{k.unit}</span>}
            </p>
            {k.sub != null && <p className="truncate text-xs text-ink-3">{k.sub}</p>}
          </Comp>
        );
      })}
    </Card>
  );
}

const TYPE = {
  IN: { label: 'In', icon: ArrowDownLeft, cls: 'text-info' },
  OUT: { label: 'Out', icon: ArrowUpRight, cls: 'text-warn' },
  CORRECTION: { label: 'Correction', icon: Diff, cls: 'text-violet' },
} as const;
/** Received / issued / correction: an arrow in the type's colour and the word, so it never relies on colour alone. */
export function TypeMark({ type, short }: { type: EntryType; short?: boolean }) {
  const t = TYPE[type] ?? TYPE.IN, Icon = t.icon;
  return <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-ink-2"><Icon className={cn('h-3.5 w-3.5', t.cls)} strokeWidth={2} />{short && type === 'CORRECTION' ? 'Corr.' : t.label}</span>;
}

/** "ROUND 1.20" with the colour only when it is not white. */
export function Stone({ shape, size, colour, className }: { shape: string; size: string; colour?: string; className?: string }) {
  return (
    <span className={cn('whitespace-nowrap text-ink', className)}>
      <span className="font-medium">{shape || '—'}</span> <span className="code num">{size || '—'}</span>
      {colour && colour !== 'WHITE' && <span className="text-ink-3"> · {colour}</span>}
    </span>
  );
}

/** How much of what was received is still there. Red when below zero, amber when low. */
export function LeftBar({ g, className }: { g: StockGroup; className?: string }) {
  const s = stockState(g);
  const share = g.inPcs > 0 ? Math.max(0, Math.min(1, g.netPcs / g.inPcs)) : 0;
  return (
    <span className={cn('flex h-1 overflow-hidden rounded-full', s === 'negative' ? 'bg-danger' : 'bg-line', className)} title={`${fmtNum(g.netPcs)} left of ${fmtNum(g.inPcs)} received`}>
      <span className={cn('rounded-full', s === 'low' ? 'bg-warn' : 'bg-ink')} style={{ width: `${share * 100}%` }} />
    </span>
  );
}

/** Order numbers typed as a ref link to their order. */
export function useOrderLinks() {
  const { data: orders } = useOrders();
  return useMemo(() => new Map((orders ?? []).map(o => [o.orderId.toUpperCase(), o._id])), [orders]);
}
export function RefLink({ value, links, className }: { value?: string; links: Map<string, string>; className?: string }) {
  if (!value) return <span className="text-ink-3">—</span>;
  const id = links.get(value.trim().toUpperCase());
  if (!id) return <span className={cn('code whitespace-nowrap text-ink-2', className)}>{value}</span>;
  return <Link href={`/orders/${id}`} onMouseEnter={() => prefetchOrder(id)} onClick={e => e.stopPropagation()} title="Open the order" className={cn('code whitespace-nowrap text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink', className)}>{value}</Link>;
}

/**
 * Ledger rows: a dense table from tablet up, two-line rows on a phone.
 * `byDay` puts a heading row above each date (with that day's movement) instead of repeating the date on every row.
 */
export function EntryRows({ entries, links, action, byDay, notes = true, onStone, className }: {
  entries: LedgerEntry[]; links: Map<string, string>; action?: (e: LedgerEntry) => ReactNode; byDay?: boolean; notes?: boolean;
  onStone?: (e: LedgerEntry) => void; className?: string;
}) {
  const days = useMemo(() => {
    const out: { date: string; list: LedgerEntry[] }[] = [];
    for (const e of entries) { const last = out[out.length - 1]; if (byDay && last?.date === e.date) last.list.push(e); else if (byDay) out.push({ date: e.date, list: [e] }); }
    return byDay ? out : [{ date: '', list: entries }];
  }, [entries, byDay]);
  const cols = 7 + (byDay ? 0 : 1) + (notes ? 1 : 0) + (action ? 1 : 0);
  const dayNote = (list: LedgerEntry[]) => { const t = totalsOf(list); return [`${list.length} ${list.length === 1 ? 'entry' : 'entries'}`, t.inPcs ? `+${fmtNum(t.inPcs)} pcs` : '', t.outPcs ? `−${fmtNum(t.outPcs)} pcs` : ''].filter(Boolean).join(' · '); };
  const stone = (e: LedgerEntry, children: ReactNode) => (onStone
    ? <Button variant="ghost" onClick={() => onStone(e)} title="Show this stone" className={linkBtn}>{children}</Button> : children);
  return (
    <div className={className}>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {!byDay && <TableHead className={TH}>Date</TableHead>}<TableHead className={TH}>Type</TableHead><TableHead className={TH}>Shape</TableHead><TableHead className={TH}>Size</TableHead><TableHead className={TH}>Colour</TableHead>
              <TableHead className={cn(TH, R)}>Pieces</TableHead><TableHead className={cn(TH, R)}>Carats</TableHead><TableHead className={TH}>Ref</TableHead>
              {notes && <TableHead className={cn(TH, 'w-[26%]')}>Notes</TableHead>}
              {action && <TableHead className={cn(TH, 'w-px')} />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {days.map(d => (
              <Fragment key={d.date || 'all'}>
                {byDay && (
                  <TableRow data-day={d.date} className="bg-sunken/50 hover:bg-sunken/50">
                    <TableCell colSpan={cols} className="h-8 px-3 py-0 text-xs">
                      <span className="num font-medium text-ink">{fmtDate(d.date)}</span><span className="ml-2 text-ink-3">{relDay(d.date)}</span><span className="num ml-3 text-ink-3">{dayNote(d.list)}</span>
                    </TableCell>
                  </TableRow>
                )}
                {d.list.map(e => {
                  const p = signedPcs(e), c = signedCt(e);
                  return (
                    <TableRow key={e.id} data-entry={e.id} className="group">
                      {!byDay && <TableCell className={cn(TD, 'num text-ink-2')}>{fmtDate(e.date)}</TableCell>}
                      <TableCell className={TD}><TypeMark type={e.type} /></TableCell>
                      <TableCell className={TD}>{stone(e, <span className="font-medium">{e.shape}</span>)}</TableCell>
                      <TableCell className={cn(TD, 'code num')}>{sizeOf(e) || '—'}</TableCell>
                      <TableCell className={cn(TD, 'text-ink-3')}>{colourOf(e)}</TableCell>
                      <TableCell className={cn(TD, R, 'font-medium')}>{sign(p, fmtNum(Math.abs(p)))}</TableCell>
                      <TableCell className={cn(TD, R, 'text-ink-2')}>{sign(c, ct(Math.abs(c)))}</TableCell>
                      <TableCell className={TD}><RefLink value={e.ref} links={links} /></TableCell>
                      {notes && <TableCell className={cn(TD, 'max-w-[260px] truncate text-ink-2')} title={e.notes || undefined}>{e.notes || ''}</TableCell>}
                      {action && <TableCell className={cn(TD, 'py-0 text-right')}><span className="opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">{action(e)}</span></TableCell>}
                    </TableRow>
                  );
                })}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="divide-y divide-line md:hidden">
        {days.map(d => (
          <Fragment key={d.date || 'all'}>
            {byDay && <li className="bg-sunken/50 px-4 py-1.5 text-xs"><span className="num font-medium text-ink">{fmtDate(d.date)}</span><span className="num ml-2 text-ink-3">{dayNote(d.list)}</span></li>}
            {d.list.map(e => {
              const p = signedPcs(e), c = signedCt(e);
              return (
                <li key={e.id} data-entry-card={e.id} className="flex items-center gap-3 px-4 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm">{stone(e, <Stone shape={e.shape} size={sizeOf(e)} colour={colourOf(e)} />)}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
                      <TypeMark type={e.type} short />{!byDay && <span className="num">{fmtDate(e.date)}</span>}{e.ref && <RefLink value={e.ref} links={links} className="text-xs" />}
                      {notes && e.notes && <span className="truncate">{e.notes}</span>}
                    </span>
                  </span>
                  <span className="num shrink-0 text-right text-sm font-medium text-ink">{sign(p, fmtNum(Math.abs(p)))}<span className="block text-xs font-normal text-ink-3">{sign(c, ct(Math.abs(c)))} ct</span></span>
                  {action && <span className="shrink-0">{action(e)}</span>}
                </li>
              );
            })}
          </Fragment>
        ))}
      </ul>
    </div>
  );
}
