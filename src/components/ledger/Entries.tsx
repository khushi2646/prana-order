'use client';
import { useMemo, useState } from 'react';
import { Download, FilterX, Search, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { downloadCsv, fmtNum, plural, todayInput, type LedgerEntry } from '@/lib/domain';
import { Button, Card, EmptyState, IconButton, Input, Menu, Select, confirm, toast } from '@/components/ui';
import { EntriesTable, byNewest, colourOf, ct, sizeOf, totalsOf, ledgerActions } from './shared';

const PAGE = 200;
const W = 'min-w-[calc(50%-4px)] flex-1 sm:min-w-[136px] sm:max-w-[170px]';
const FILTERS = ['type', 'shape', 'size', 'colour', 'ref', 'from', 'to', 'q'] as const;
const uniq = (list: string[]) => [...new Set(list.filter(Boolean))];
const bySize = (a: string, b: string) => parseFloat(a) - parseFloat(b) || a.localeCompare(b);

export function exportEntries(filename: string, rows: LedgerEntry[]) {
  downloadCsv(filename, [['Date', 'Type', 'Shape', 'Size', 'Colour', 'Pieces', 'Carats', 'Ref', 'Notes'],
    ...rows.map(e => [e.date, e.type, e.shape, sizeOf(e), colourOf(e), e.pieces, e.carats, e.ref ?? '', e.notes ?? ''])]);
}

export function Entries({ entries, get, set }: { entries: LedgerEntry[]; get: (k: string) => string; set: (patch: Record<string, string | null>) => void }) {
  const type = get('type'), shape = get('shape'), size = get('size'), colour = get('colour'), from = get('from'), to = get('to');
  // Typed filters are held here so typing is never held up by the address bar; the URL is updated alongside.
  const [text, setText] = useState(() => get('q'));
  const [ref, setRef] = useState(() => get('ref'));
  const [shown, setShown] = useState(PAGE);

  const sorted = useMemo(() => [...entries].sort(byNewest), [entries]);
  const shapes = useMemo(() => uniq(entries.map(e => e.shape)).sort(), [entries]);
  const sizes = useMemo(() => uniq(entries.filter(e => !shape || e.shape === shape).map(sizeOf)).sort(bySize), [entries, shape]);
  const colours = useMemo(() => uniq(entries.map(colourOf)).sort(), [entries]);

  const filtered = useMemo(() => {
    const q = text.trim().toLowerCase(), r = ref.trim().toLowerCase();
    return sorted.filter(e => {
      if (type && e.type !== type) return false;
      if (shape && e.shape !== shape) return false;
      if (size && sizeOf(e) !== size) return false;
      if (colour && colourOf(e) !== colour) return false;
      if (from && e.date < from) return false;
      if (to && e.date > to) return false;
      if (r && !(e.ref ?? '').toLowerCase().includes(r)) return false;
      if (q && !`${e.shape} ${e.size} ${sizeOf(e)} ${colourOf(e)} ${e.ref ?? ''} ${e.notes ?? ''} ${e.date} ${e.type}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sorted, type, shape, size, colour, from, to, text, ref]);
  const t = useMemo(() => totalsOf(filtered), [filtered]);
  const active = FILTERS.some(k => get(k)) || !!text || !!ref;
  const clear = () => { setText(''); setRef(''); setShown(PAGE); set(Object.fromEntries(FILTERS.map(k => [k, null]))); };
  const pick = (k: string, v: string) => { setShown(PAGE); set(k === 'shape' ? { shape: v, size: null } : { [k]: v }); };

  const remove = async (e: LedgerEntry) => {
    const ok = await confirm({ title: 'Delete this entry?', danger: true, confirmLabel: 'Delete',
      message: <>{e.type} of <b>{fmtNum(e.pieces)}</b> × {e.shape} {sizeOf(e)} on {e.date}{e.ref ? ` (${e.ref})` : ''}. Stock is recalculated without it.</> });
    if (!ok) return;
    try {
      await ledgerActions.remove(e.id);
      toast.success('Entry deleted', { label: 'Undo', onClick: () => { ledgerActions.add(e).then(() => toast.info('Entry restored'), err => toast.error(err)); } });
    } catch (err) { toast.error(err); }
  };

  const day = todayInput();
  return (
    <div className="space-y-3">
      <Card className="!p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input className="min-w-[220px] flex-[2_1_260px]" prefix={<Search />} value={text} placeholder="Search shape, size, ref, notes, date…" aria-label="Search entries"
            onChange={e => { setText(e.target.value); setShown(PAGE); set({ q: e.target.value }); }} />
          <Select className={W} aria-label="Type" value={type} onChange={e => pick('type', e.target.value)} placeholder="All types" options={[{ value: 'IN', label: 'In' }, { value: 'OUT', label: 'Out' }, { value: 'CORRECTION', label: 'Correction' }]} />
          <Select className={W} aria-label="Shape" value={shape} onChange={e => pick('shape', e.target.value)} placeholder="All shapes" options={shape && !shapes.includes(shape) ? [shape, ...shapes] : shapes} />
          <Select className={W} aria-label="Size" value={size} onChange={e => pick('size', e.target.value)} placeholder="All sizes" options={size && !sizes.includes(size) ? [size, ...sizes] : sizes} />
          <Select className={W} aria-label="Colour" value={colour} onChange={e => pick('colour', e.target.value)} placeholder="All colours" options={colour && !colours.includes(colour) ? [colour, ...colours] : colours} />
          <Input value={ref} placeholder="Ref contains…" aria-label="Ref" className={cn(W, 'code')} onChange={e => { setRef(e.target.value); setShown(PAGE); set({ ref: e.target.value }); }} />
          <label className="flex w-full items-center gap-1.5 text-xs text-ink-3 sm:w-auto"><span className="w-8 sm:w-auto">From</span><Input type="date" aria-label="From date" value={from} max={to || undefined} onChange={e => pick('from', e.target.value)} className={cn('min-w-0 flex-1 sm:w-[150px] sm:flex-none', !from && 'text-ink-3')} /></label>
          <label className="flex w-full items-center gap-1.5 text-xs text-ink-3 sm:w-auto"><span className="w-8 sm:w-auto">to</span><Input type="date" aria-label="To date" value={to} min={from || undefined} onChange={e => pick('to', e.target.value)} className={cn('min-w-0 flex-1 sm:w-[150px] sm:flex-none', !to && 'text-ink-3')} /></label>
          <Button variant="ghost" disabled={!active} icon={<FilterX className="h-4 w-4" />} onClick={clear}>Clear</Button>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-1 text-sm text-ink-2" data-testid="entry-totals">
        <span><span className="num font-semibold text-ink">{fmtNum(filtered.length)}</span> {filtered.length === 1 ? 'entry' : 'entries'}{active && <span className="text-ink-3"> of {fmtNum(entries.length)}</span>}</span>
        <span>In <span className="num font-semibold text-ok">{fmtNum(t.inPcs)}</span> pcs · <span className="num">{ct(t.inCt)}</span> ct</span>
        <span>Out <span className="num font-semibold text-danger">{fmtNum(t.outPcs)}</span> pcs · <span className="num">{ct(t.outCt)}</span> ct</span>
        <span>Net <span className={cn('num font-semibold', t.netPcs < 0 ? 'text-danger' : 'text-ink')}>{fmtNum(t.netPcs)}</span> pcs · <span className="num">{ct(t.netCt)}</span> ct</span>
        <span className="ml-auto">
          {active
            ? <Menu trigger={toggle => <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={toggle}>Export CSV</Button>}
                items={[{ label: `Filtered entries (${fmtNum(filtered.length)})`, onSelect: () => exportEntries(`diamond-ledger-filtered-${day}.csv`, filtered) }, { label: `All entries (${fmtNum(entries.length)})`, onSelect: () => exportEntries(`diamond-ledger-${day}.csv`, sorted) }]} />
            : <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} disabled={!entries.length} onClick={() => exportEntries(`diamond-ledger-${day}.csv`, sorted)}>Export CSV</Button>}
        </span>
      </div>

      <Card pad={false} className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState icon={<Search />} title={entries.length ? 'No entries match these filters' : 'No entries yet'} description={entries.length ? undefined : 'Entries appear here as soon as stones are received or issued.'}
            action={active ? <Button onClick={clear}>Clear filters</Button> : undefined} />
        ) : (
          <>
            <EntriesTable entries={filtered.slice(0, shown)}
              action={e => <IconButton label="Delete entry" variant="danger-ghost" onClick={() => void remove(e)}><Trash2 className="h-3.5 w-3.5" /></IconButton>} />
            {filtered.length > shown && (
              <div className="flex items-center justify-center gap-3 border-t border-line px-4 py-2.5 text-sm text-ink-3">
                Showing {fmtNum(shown)} of {fmtNum(filtered.length)}
                <Button size="sm" onClick={() => setShown(n => n + PAGE)}>Show {Math.min(PAGE, filtered.length - shown)} more</Button>
                <Button size="sm" variant="ghost" onClick={() => setShown(filtered.length)}>Show all</Button>
              </div>
            )}
          </>
        )}
      </Card>
      {filtered.length > 0 && <p className="px-1 text-xs text-ink-3">{plural(filtered.length, 'entry', 'entries')}, newest first. Sizes are shown in the standard format.</p>}
    </div>
  );
}
