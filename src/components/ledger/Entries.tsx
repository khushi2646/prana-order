'use client';
import { useMemo, useState } from 'react';
import { Download, FilterX, Search, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { downloadCsv, fmtNum, toDateInput, todayInput, type LedgerEntry } from '@/lib/domain';
import { Button, Card, EmptyState, IconButton, Input, Menu, Segmented, Select, confirm, toast } from '@/components/kit';
import { EntryRows, byNewest, colourOf, ct, ledgerActions, sizeOf, totalsOf, useOrderLinks, type Patch } from './shared';

const PAGE = 200;
const W = 'w-[calc(50%-4px)] sm:w-[132px]';
const FILTERS = ['type', 'shape', 'size', 'colour', 'ref', 'from', 'to', 'q'] as const;
const uniq = (list: string[]) => [...new Set(list.filter(Boolean))];
const bySize = (a: string, b: string) => parseFloat(a) - parseFloat(b) || a.localeCompare(b);
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return toDateInput(d); };
type TypeFilter = '' | 'IN' | 'OUT' | 'CORRECTION';

export function exportEntries(filename: string, rows: LedgerEntry[]) {
  downloadCsv(filename, [['Date', 'Type', 'Shape', 'Size', 'Colour', 'Pieces', 'Carats', 'Ref', 'Notes'],
    ...rows.map(e => [e.date, e.type, e.shape, sizeOf(e), colourOf(e), e.pieces, e.carats, e.ref ?? '', e.notes ?? ''])]);
}

export function Entries({ entries, get, set, openStone }: { entries: LedgerEntry[]; get: (k: string) => string; set: (patch: Patch) => void; openStone: (id: string) => void }) {
  const type = get('type') as TypeFilter, shape = get('shape'), size = get('size'), colour = get('colour'), from = get('from'), to = get('to');
  // Typed filters are held here so typing is never held up by the address bar; the URL is updated alongside.
  const [text, setText] = useState(() => get('q'));
  const [ref, setRef] = useState(() => get('ref'));
  const [shown, setShown] = useState(PAGE);
  const [custom, setCustom] = useState(false);
  const links = useOrderLinks();

  const sorted = useMemo(() => [...entries].sort(byNewest), [entries]);
  const shapes = useMemo(() => uniq(entries.map(e => e.shape)).sort(), [entries]);
  const sizes = useMemo(() => uniq(entries.filter(e => !shape || e.shape === shape).map(sizeOf)).sort(bySize), [entries, shape]);
  const colours = useMemo(() => uniq(entries.map(colourOf)).sort(), [entries]);

  // Everything except the type filter, so the type switch can show how many of each there are.
  const base = useMemo(() => {
    const q = text.trim().toLowerCase(), r = ref.trim().toLowerCase();
    return sorted.filter(e => {
      if (shape && e.shape !== shape) return false;
      if (size && sizeOf(e) !== size) return false;
      if (colour && colourOf(e) !== colour) return false;
      if (from && e.date < from) return false;
      if (to && e.date > to) return false;
      if (r && !(e.ref ?? '').toLowerCase().includes(r)) return false;
      if (q && !`${e.shape} ${e.size} ${sizeOf(e)} ${colourOf(e)} ${e.ref ?? ''} ${e.notes ?? ''} ${e.date} ${e.type}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sorted, shape, size, colour, from, to, text, ref]);
  const filtered = useMemo(() => (type ? base.filter(e => e.type === type) : base), [base, type]);
  const t = useMemo(() => totalsOf(filtered), [filtered]);
  const n = (k: TypeFilter) => (k ? base.filter(e => e.type === k).length : base.length);
  const active = FILTERS.some(k => get(k)) || !!text || !!ref;
  const clear = () => { setText(''); setRef(''); setShown(PAGE); setCustom(false); set(Object.fromEntries(FILTERS.map(k => [k, null]))); };
  const pick = (k: string, v: string) => { setShown(PAGE); set(k === 'shape' ? { shape: v, size: null } : { [k]: v }); };

  const day = todayInput();
  const periods: Record<string, { from: string; to: string }> = { today: { from: day, to: day }, '7': { from: daysAgo(6), to: '' }, '30': { from: daysAgo(29), to: '' }, month: { from: `${day.slice(0, 8)}01`, to: '' } };
  const period = !from && !to ? (custom ? 'custom' : '') : Object.entries(periods).find(([, p]) => p.from === from && p.to === to)?.[0] ?? 'custom';
  const setPeriod = (v: string) => { setShown(PAGE); setCustom(v === 'custom'); if (v !== 'custom') set({ from: periods[v]?.from || null, to: periods[v]?.to || null }); };

  const remove = async (e: LedgerEntry) => {
    const ok = await confirm({ title: 'Delete this entry?', danger: true, confirmLabel: 'Delete',
      message: <>{e.type} of <b>{fmtNum(e.pieces)}</b> × {e.shape} {sizeOf(e)} on {e.date}{e.ref ? ` (${e.ref})` : ''}. Stock is recalculated without it.</> });
    if (!ok) return;
    try {
      await ledgerActions.remove(e.id);
      toast.success('Entry deleted', { label: 'Undo', onClick: () => { ledgerActions.add(e).then(() => toast.info('Entry restored'), err => toast.error(err)); } });
    } catch (err) { toast.error(err); }
  };

  const total = (label: string, pcs: number, carats: number, tone?: string) => (
    <span className="whitespace-nowrap">{label} <span className={cn('num font-semibold text-ink', tone)}>{fmtNum(pcs)}</span> pcs <span className="num text-ink-3">· {ct(carats)} ct</span></span>
  );
  return (
    <Card pad={false} className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 p-3">
        <Input className="min-w-full flex-1 sm:min-w-[200px]" prefix={<Search />} value={text} placeholder="Search shape, size, ref, notes, date…" aria-label="Search entries"
          onChange={e => { setText(e.target.value); setShown(PAGE); set({ q: e.target.value }); }} />
        <Segmented<TypeFilter | 'ALL'> value={type || 'ALL'} onChange={v => pick('type', v === 'ALL' ? '' : v)} className="max-w-full overflow-x-auto"
          options={([['', 'All'], ['IN', 'In'], ['OUT', 'Out'], ['CORRECTION', 'Corrections']] as const).map(([value, label]) => ({ value: value || 'ALL' as const, label: <>{label}<span className="num text-2xs font-normal text-ink-3">{n(value)}</span></> }))} />
        <Select className={W} aria-label="Shape" value={shape} onChange={e => pick('shape', e.target.value)} placeholder="All shapes" options={shape && !shapes.includes(shape) ? [shape, ...shapes] : shapes} />
        <Select className={W} aria-label="Size" value={size} onChange={e => pick('size', e.target.value)} placeholder="All sizes" options={size && !sizes.includes(size) ? [size, ...sizes] : sizes} />
        {(colours.length > 1 || colour) && <Select className={W} aria-label="Colour" value={colour} onChange={e => pick('colour', e.target.value)} placeholder="All colours" options={colour && !colours.includes(colour) ? [colour, ...colours] : colours} />}
        <Input value={ref} placeholder="Ref" aria-label="Ref" className={cn(W, 'code')} onChange={e => { setRef(e.target.value); setShown(PAGE); set({ ref: e.target.value }); }} />
        <Select className={W} aria-label="Period" value={period} onChange={e => setPeriod(e.target.value)} placeholder="Any date"
          options={[{ value: 'today', label: 'Today' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: 'month', label: 'This month' }, { value: 'custom', label: 'Custom range' }]} />
        {period === 'custom' && (
          <span className="flex w-full items-center gap-1.5 text-xs text-ink-3 sm:w-auto">
            <Input type="date" aria-label="From date" value={from} max={to || undefined} onChange={e => pick('from', e.target.value)} className={cn('min-w-0 flex-1 sm:w-[136px] sm:flex-none', !from && 'text-ink-3')} />
            to
            <Input type="date" aria-label="To date" value={to} min={from || undefined} onChange={e => pick('to', e.target.value)} className={cn('min-w-0 flex-1 sm:w-[136px] sm:flex-none', !to && 'text-ink-3')} />
          </span>
        )}
        {active && <Button variant="ghost" icon={<FilterX className="h-3.5 w-3.5" />} onClick={clear}>Clear</Button>}
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-y border-line bg-sunken/40 px-4 py-2 text-xs text-ink-2" data-testid="entry-totals">
        <span className="whitespace-nowrap"><span className="num font-semibold text-ink">{fmtNum(filtered.length)}</span> {filtered.length === 1 ? 'entry' : 'entries'}{active && <span className="text-ink-3"> of {fmtNum(entries.length)}</span>}</span>
        {total('Received', t.inPcs, t.inCt)}
        {total('Issued', t.outPcs, t.outCt)}
        {total('Net', t.netPcs, t.netCt, t.netPcs < 0 ? 'text-danger!' : undefined)}
        <span className="ml-auto">
          {active
            ? <Menu trigger={toggle => <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={toggle}>Export CSV</Button>}
                items={[{ label: `Filtered entries (${fmtNum(filtered.length)})`, onSelect: () => exportEntries(`diamond-ledger-filtered-${day}.csv`, filtered) }, { label: `All entries (${fmtNum(entries.length)})`, onSelect: () => exportEntries(`diamond-ledger-${day}.csv`, sorted) }]} />
            : <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} disabled={!entries.length} onClick={() => exportEntries(`diamond-ledger-${day}.csv`, sorted)}>Export CSV</Button>}
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={<Search />} title={entries.length ? 'No entries match these filters' : 'No entries yet'} description={entries.length ? undefined : 'Entries appear here as soon as stones are received or issued.'}
          action={active ? <Button onClick={clear}>Clear filters</Button> : undefined} />
      ) : (
        <>
          <EntryRows entries={filtered.slice(0, shown)} links={links} byDay onStone={e => openStone(`${e.shape}|${sizeOf(e)}|${colourOf(e)}`)}
            action={e => <IconButton label="Delete entry" className="text-ink-3! hover:bg-danger-soft! hover:text-danger!" onClick={() => void remove(e)}><Trash2 className="h-3.5 w-3.5" /></IconButton>} />
          {filtered.length > shown && (
            <div className="flex items-center justify-center gap-3 border-t border-line px-4 py-2.5 text-sm text-ink-3">
              Showing {fmtNum(shown)} of {fmtNum(filtered.length)}
              <Button size="sm" onClick={() => setShown(v => v + PAGE)}>Show {Math.min(PAGE, filtered.length - shown)} more</Button>
              <Button size="sm" variant="ghost" onClick={() => setShown(filtered.length)}>Show all</Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
