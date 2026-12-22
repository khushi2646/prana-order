'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Gem, MessageSquareText, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useGauge, useLedger } from '@/lib/client';
import { STONE_TYPES } from '@/lib/catalog';
import { canonSize, fmtCt, fmtINR, fmtNum, lookupGaugeBySize, plural, type StoneLine } from '@/lib/domain';
import { Button, Card, IconButton, Input, Kbd, Select, Tip, toast } from '@/components/kit';
import { ColourInput, ShapeInput, StoneSizeInput, cleanStoneLines } from '@/components/domain';
import { isDiamond, lineMath, lineTotals, type ProductEditor, type Slot } from './editor';
import { QUIET_MD } from './fields';

/** A line on screen: the stored line plus a local key so rows keep their boxes when one above is removed. */
type Line = StoneLine & { _k?: string };
let seq = 0;
const newKey = () => `n${++seq}`;
const keyOf = (l: Line, i: number) => l._k ?? l._id ?? `i${i}`;
const sameLines = (a: StoneLine[], b: StoneLine[]) => JSON.stringify(cleanStoneLines(a)) === JSON.stringify(cleanStoneLines(b));
const num = (v: string) => (v === '' ? undefined : Number(v));

/**
 * Unsaved stone lines of the open version. Nothing is sent until Save, so a half-typed row never reaches the catalogue.
 * The draft lives above the panels so the totals at the top follow what is being typed.
 */
export function useStoneDraft(slot: Slot, editor: ProductEditor, onDirty: (dirty: boolean) => void) {
  // Old records can hold sizes like "1.5" or "3X5": always show (and compare) the canonical form.
  const stored = useMemo<Line[]>(() => slot.stoneLines.map(l => (l.size ? { ...l, size: canonSize(l.shape, l.size) } : l)), [slot.stoneLines]);
  const [draft, setDraft] = useState<Line[] | null>(null);
  const [saving, setSaving] = useState(false);
  // Another version was opened: its lines start from what is stored (the page has already asked about unsaved changes).
  const [forSlot, setForSlot] = useState(slot.number);
  if (forSlot !== slot.number) { setForSlot(slot.number); setDraft(null); }
  const lines = draft ?? stored;
  const dirty = useMemo(() => draft != null && !sameLines(draft, stored), [draft, stored]);

  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);

  const save = async () => {
    if (!draft || saving) return;
    const clean = cleanStoneLines(draft);
    setSaving(true);
    try {
      await (slot.number === 1 ? editor.update({ stoneLines: clean }) : editor.updateVersion(slot.number, { stoneLines: clean }));
      setDraft(null);
      toast.success('Stone lines saved');
    } catch { /* the editor has already explained and rolled back; the draft stays so nothing typed is lost */ }
    finally { setSaving(false); }
  };
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  useEffect(() => {
    if (!dirty) return;
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void saveRef.current(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dirty]);

  return { lines, dirty, saving, change: setDraft, save, discard: () => setDraft(null) };
}
export type StoneDraft = ReturnType<typeof useStoneDraft>;

// Columns on a wide screen: type, shape, size, colour, pieces, weight, value, stock, row actions.
const COLS = 'md:grid-cols-[116px_minmax(88px,1.2fr)_minmax(80px,1fr)_minmax(68px,0.9fr)_52px_84px_84px_56px_72px]';
// Every cell is placed by hand on a wide screen so the note under shape, size and colour can share the row.
const AT = ['md:col-start-1 md:row-start-1', 'md:col-start-2 md:row-start-1', 'md:col-start-3 md:row-start-1', 'md:col-start-4 md:row-start-1', 'md:col-start-5 md:row-start-1', 'md:col-start-6 md:row-start-1', 'md:col-start-7 md:row-start-1', 'md:col-start-8 md:row-start-1', 'md:col-start-9 md:row-start-1'];
const CELL = cn(QUIET_MD, '[&_:is([data-slot=input],[data-slot=native-select])]:px-2! md:[&_.lucide-chevron-down]:hidden!');
const sub = 'mt-px block truncate px-2 text-2xs leading-4 text-ink-3';

/**
 * Stone lines of the base product or of one version: what the stone is, how many, the weight, and next to it what the gauge
 * and the ledger say (carat per stone, rate, value, pieces in stock). Weight fills in from the gauge as shape, size and pieces are typed.
 */
export function StonesPanel({ slot, draft }: { slot: Slot; draft: StoneDraft }) {
  const { lines, dirty, saving, change, save, discard } = draft as StoneDraft & { lines: Line[] };
  const { data: gauge } = useGauge();
  const { stock, data: ledger } = useLedger();
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [notes, setNotes] = useState<Set<string>>(() => new Set());

  const math = useMemo(() => lines.map(l => lineMath(l, gauge, stock)), [lines, gauge, stock]);
  const totals = useMemo(() => lineTotals(lines), [lines]);
  const values = useMemo(() => {
    let d = 0;
    lines.forEach((l, i) => { if (isDiamond(l)) d += math[i].value ?? 0; });
    return d;
  }, [lines, math]);
  const cover = useMemo(() => {
    let need = 0, ok = 0;
    lines.forEach((l, i) => { if (!l.shape || !l.size || !l.count) return; need++; if ((math[i].stock?.netPcs ?? 0) >= l.count) ok++; });
    return { need, ok };
  }, [lines, math]);

  const patch = (i: number, p: Partial<StoneLine>) => {
    change(lines.map((l, idx) => {
      if (idx !== i) return l;
      const next = { ...l, ...p };
      if ('shape' in p || 'size' in p || 'count' in p) {
        const hit = lookupGaugeBySize(gauge, next.shape, canonSize(next.shape, next.size));
        if (hit && next.count != null) next.totalWeight = +(next.count * hit.caratPerStone).toFixed(3);
      }
      return next;
    }));
  };
  const add = () => {
    const last = lines[lines.length - 1];
    const k = newKey(); setFocusKey(k);
    change([...lines, { _k: k, stoneType: last?.stoneType || 'Diamond', shape: last?.shape || '', size: '', colour: last?.colour || 'WHITE', count: undefined, totalWeight: undefined, setting: last?.setting || '', remarks: '' }]);
  };
  const toggleNotes = (k: string) => setNotes(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const count = cleanStoneLines(lines).length;
  const hasColour = totals.cP > 0 || totals.cW > 0, hasDia = totals.dP > 0 || totals.dW > 0;

  return (
    <Card pad={false} className="overflow-visible">
      <div className="flex h-11 items-center justify-between gap-3 border-b border-line px-4">
        <h2 className="flex min-w-0 items-baseline gap-2 text-sm font-semibold text-ink">
          <span className="shrink-0">Stone lines</span>
          <span className="num truncate text-xs font-normal text-ink-3">{count ? `${count} in ${slot.number === 1 ? 'V1' : slot.label}` : slot.number === 1 ? 'V1' : slot.label}</span>
        </h2>
        <div className="flex shrink-0 items-center gap-3">
          {ledger && cover.need > 0 && (
            <Tip label="Lines the diamond ledger can cover for one piece of this design">
              <span className={cn('num hidden items-center gap-1.5 text-xs sm:flex', cover.ok === cover.need ? 'text-ok' : 'text-ink-3')}>
                <span className={cn('h-1.5 w-1.5 rounded-full', cover.ok === cover.need ? 'bg-ok' : cover.ok === 0 ? 'bg-danger' : 'bg-warn')} />
                {cover.ok === cover.need ? 'All in stock for one piece' : `In stock for ${cover.ok} of ${plural(cover.need, 'line')}`}
              </span>
            </Tip>
          )}
          <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={add}>Add stone line</Button>
        </div>
      </div>

      {lines.length === 0 ? (
        <div className="flex items-center gap-3 px-4 py-6 text-sm text-ink-3">
          <Gem className="h-5 w-5 shrink-0" strokeWidth={1.5} />
          <p>No stone lines yet. <Button size="xs" variant="ghost" onClick={add} className="h-auto p-0 text-sm font-medium text-ink underline-offset-2 hover:bg-transparent hover:underline dark:hover:bg-transparent">Add the first one</Button>: the weight fills in from the gauge as soon as shape, size and pieces are known.</p>
        </div>
      ) : (
        <div className="md:overflow-x-auto">
          <div className="md:min-w-[748px]">
            <div className={cn('hidden h-8 items-center gap-x-1 border-b border-line px-2 text-xs font-medium text-ink-3 md:grid', COLS)}>
              <span className="px-2">Type</span><span className="px-2">Shape</span><span className="px-2">Size mm</span><span className="px-2">Colour</span>
              <span className="px-2 text-right">Pieces</span><span className="px-2 text-right">Carats</span><span className="px-2 text-right">Value</span><span className="px-2 text-right">Stock</span><span />
            </div>
            <div className="divide-y divide-line">
              {lines.map((l, i) => {
                const k = keyOf(l, i), m = math[i], last = i === lines.length - 1;
                const dia = isDiamond(l);
                const short = l.count && m.stock ? Math.max(0, l.count - m.stock.netPcs) : 0;
                const open = notes.has(k);
                const onEnter = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && last) { e.preventDefault(); add(); } };
                return (
                  <div key={k} data-stone-row className={cn('group grid grid-cols-12 items-start gap-x-1 gap-y-1 px-2 py-1.5 md:py-1', COLS)}>
                    <div className={cn('relative order-4 col-span-5 md:col-span-1', AT[0], QUIET_MD, '[&_:is([data-slot=input],[data-slot=native-select])]:pl-5! [&_:is([data-slot=input],[data-slot=native-select])]:pr-1! [&_.lucide-chevron-down]:hidden!')}>
                      <span className={cn('pointer-events-none absolute left-2 top-[11px] z-[1] h-1.5 w-1.5 rounded-full', !l.stoneType ? 'bg-line-strong' : dia ? 'bg-ink' : 'bg-violet')} />
                      <Select size="sm" aria-label="Stone type" value={l.stoneType ?? ''} onChange={e => patch(i, { stoneType: e.target.value })} options={[...STONE_TYPES]} placeholder="Type…" className="[&_.lucide-chevron-down]:right-1.5! [&_.lucide-chevron-down]:h-3.5! [&_.lucide-chevron-down]:w-3.5!" />
                    </div>
                    <div className={cn('order-1 col-span-4 md:col-span-1', AT[1], CELL, 'max-md:[&_:is([data-slot=input],[data-slot=native-select])]:pr-6!')}><ShapeInput size="sm" autoFocus={k === focusKey} value={l.shape ?? ''} onChange={v => patch(i, { shape: v })} /></div>
                    <div className={cn('order-2 col-span-4 md:col-span-1', AT[2], CELL)}><StoneSizeInput size="sm" shape={l.shape} value={l.size ?? ''} onChange={v => patch(i, { size: v })} /></div>
                    <div className={cn('order-3 col-span-4 md:col-span-1', AT[3], CELL, 'max-md:[&_:is([data-slot=input],[data-slot=native-select])]:pr-6!')}><ColourInput size="sm" value={l.colour ?? ''} onChange={v => patch(i, { colour: v })} /></div>
                    <div className={cn('relative order-5 col-span-3 md:col-span-1', AT[4], CELL, 'max-md:[&_:is([data-slot=input],[data-slot=native-select])]:pr-8!')}>
                      <span className="pointer-events-none absolute right-2 top-1.5 text-xs text-ink-3 md:hidden">pcs</span>
                      <Input size="sm" type="number" min={0} step={1} inputMode="numeric" aria-label="Pieces" className="num text-right" placeholder="0" value={l.count ?? ''} onChange={e => patch(i, { count: num(e.target.value) })} onKeyDown={onEnter} />
                    </div>
                    <div className={cn('relative order-6 col-span-4 md:col-span-1', AT[5], CELL, 'max-md:[&_:is([data-slot=input],[data-slot=native-select])]:pr-7!')}>
                      <span className="pointer-events-none absolute right-2 top-1.5 text-xs text-ink-3 md:hidden">ct</span>
                      <Input size="sm" type="number" min={0} step={0.001} inputMode="decimal" aria-label="Total weight in carats" className="num text-right" placeholder="0.000" value={l.totalWeight ?? ''} onChange={e => patch(i, { totalWeight: num(e.target.value) })} onKeyDown={onEnter} />
                      {m.hit && <span className={cn(sub, 'num text-right', !m.hit.isExact && 'text-warn')} title={m.hit.isExact ? 'Carat per stone, from the gauge' : `The gauge has no ${l.shape} ${l.size}: this is the weight of the nearest size, ${m.hit.matchedSizeStr}`}>{m.hit.isExact ? '' : '≈ '}{m.hit.caratPerStone}/pc</span>}
                    </div>
                    <div className={cn('order-7 col-span-4 min-w-0 px-2 md:col-span-1 md:text-right', AT[6])}>
                      <span className={cn('num block truncate text-sm leading-7', m.value != null ? 'text-ink' : 'text-ink-3')}>{m.value != null ? fmtINR(m.value) : '—'}</span>
                      {m.rate != null && <span className="num block truncate text-2xs leading-4 text-ink-3 md:-mx-2 md:text-right" title="Rate per carat, from the gauge">{fmtINR(m.rate)}/ct</span>}
                    </div>
                    <div className={cn('order-8 col-span-3 min-w-0 px-2 md:col-span-1 md:text-right', AT[7])}>
                      {m.stock
                        ? <Tip label={`${fmtNum(m.stock.netPcs)} pcs · ${fmtCt(m.stock.netCt)} in the ledger`}><span className={cn('num block truncate text-sm leading-7', m.stock.netPcs <= 0 || short > 0 ? 'font-medium text-danger' : 'text-ok')}>{fmtNum(m.stock.netPcs)}</span></Tip>
                        : <span className="block text-sm leading-7 text-ink-3" title={l.shape && l.size ? 'Nothing in the ledger for this stone' : undefined}>{l.shape && l.size && ledger ? '0' : '—'}</span>}
                      {short > 0 ? <span className="num block truncate text-2xs leading-4 text-danger md:-mx-2 md:text-right">short {fmtNum(short)}</span> : <span className="block text-2xs leading-4 text-ink-3 md:hidden">in stock</span>}
                    </div>
                    <div className={cn('order-9 col-span-5 flex h-7 items-center justify-end md:col-span-1 md:opacity-0 md:transition-opacity md:focus-within:opacity-100 md:group-hover:opacity-100', AT[8])}>
                      <IconButton size="xs" label={open ? 'Hide setting and remarks' : 'Setting and remarks'} className={cn((l.setting || l.remarks) && 'text-ink')} onClick={() => toggleNotes(k)}><MessageSquareText className="h-3.5 w-3.5" /></IconButton>
                      <IconButton size="xs" label="Duplicate row" onClick={() => change([...lines.slice(0, i + 1), { ...l, _id: undefined, _k: newKey() }, ...lines.slice(i + 1)])}><Copy className="h-3.5 w-3.5" /></IconButton>
                      <IconButton size="xs" label="Remove row" variant="danger-ghost" onClick={() => change(lines.filter((_, idx) => idx !== i))}><Trash2 className="h-3.5 w-3.5" /></IconButton>
                    </div>
                    {open ? (
                      <div className="order-10 col-span-full grid grid-cols-1 gap-1 pb-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:row-start-2 md:pl-[120px]">
                        <Input size="sm" aria-label="Setting" placeholder="Setting" value={l.setting ?? ''} onChange={e => patch(i, { setting: e.target.value })} />
                        <Input size="sm" aria-label="Remarks" placeholder="Remarks" autoFocus={!l.setting && !l.remarks} value={l.remarks ?? ''} onChange={e => patch(i, { remarks: e.target.value })} />
                      </div>
                    ) : (l.setting || l.remarks) && (
                      <Button size="xs" variant="ghost" onClick={() => toggleNotes(k)} title="Edit setting and remarks" className="order-10 col-span-full -mt-1 block h-4 truncate rounded-sm px-0 pl-2 text-left text-2xs leading-4 font-normal text-ink-3 hover:bg-transparent hover:text-ink md:col-span-3 md:col-start-2 md:row-start-1 md:mt-[29px] md:self-start dark:hover:bg-transparent">
                        {[l.setting && `Setting: ${l.setting}`, l.remarks].filter(Boolean).join(' · ')}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>

            {(hasDia || hasColour) && (
              <div className="border-t border-line bg-sunken/50 py-1 text-sm">
                {([['Diamonds', hasDia, totals.dP, totals.dW, values, 'bg-ink'], ['Colour stones', hasColour, totals.cP, totals.cW, 0, 'bg-violet']] as const).filter(r => r[1]).map(([label, , pcs, ct, value, dot]) => (
                  <div key={label} className={cn('grid grid-cols-12 items-center gap-x-1 px-2 leading-7', COLS)}>
                    <span className="col-span-12 flex items-center gap-2 px-2 font-medium text-ink md:col-span-4"><span className={cn('h-1.5 w-1.5 rounded-full', dot)} />{label}</span>
                    <span className="num col-span-4 px-2 text-right font-semibold text-ink md:col-span-1">{fmtNum(pcs)}<span className="font-normal text-ink-3 md:hidden"> pcs</span></span>
                    <span className="num col-span-4 px-2 text-right font-semibold text-ink md:col-span-1">{ct > 0 ? ct.toFixed(3).replace(/\.?0+$/, '') : '—'}<span className="font-normal text-ink-3 md:hidden">{ct > 0 ? ' ct' : ''}</span></span>
                    <span className="num col-span-4 px-2 text-right font-semibold text-ink md:col-span-1">{value > 0 ? fmtINR(value) : ''}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {dirty && (
        <div className="sticky bottom-[124px] z-10 m-2 flex animate-rise-in flex-wrap items-center justify-between gap-2 rounded-lg border border-line-strong bg-raised px-3 py-2 shadow-lift md:bottom-3">
          <p className="flex items-center gap-2 text-sm font-medium text-ink"><span className="h-1.5 w-1.5 rounded-full bg-warn" />Stone lines changed, not saved yet</p>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" disabled={saving} onClick={discard}>Discard</Button>
            <Button size="sm" variant="primary" loading={saving} onClick={() => void save()}>Save stone lines<Kbd className="ml-1 hidden border-white/30 bg-transparent text-brand-on sm:inline-flex">⌘S</Kbd></Button>
          </div>
        </div>
      )}
    </Card>
  );
}
