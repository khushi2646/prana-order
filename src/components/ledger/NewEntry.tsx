'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CornerDownLeft, Undo2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { getPref, setPref, useGauge, useOrders } from '@/lib/client';
import { canonSize, fmtNum, isOrderClosed, lookupGaugeBySize, parseSize, stockKey, todayInput, type LedgerData, type LedgerEntry, type StockGroup } from '@/lib/domain';
import { Button, Card, Combobox, Field, Input, Kbd, SectionTitle, Segmented, toast, type ComboOption } from '@/components/ui';
import { ColourInput, ShapeInput, StoneSizeInput } from '@/components/domain';
import { EntriesTable, byNewest, ct, newEntryId, ledgerActions, type EntryType } from './shared';

interface Form { date: string; type: EntryType; shape: string; size: string; colour: string; pieces: string; carats: string; ref: string; notes: string }
interface Kept { type: EntryType; shape: string; colour: string }
const PREF = 'ledger.entry';

/** Sizes worth suggesting for a shape: every size that has ledger entries, plus the saved sizes list (which is not per shape). */
function knownSizes(shape: string, stockList: StockGroup[], saved: string[] = []): string[] {
  if (!shape) return [];
  const round = shape === 'ROUND', out = new Set<string>();
  for (const g of stockList) if (g.shape === shape && parseSize(g.size).L != null) out.add(g.size);
  for (const s of saved) { const p = parseSize(s); if (p.L == null) continue; if (round ? (p.W == null || p.W === p.L) : p.W != null) out.add(canonSize(shape, s)); }
  return [...out].sort((a, b) => parseFloat(a) - parseFloat(b) || a.localeCompare(b));
}

export function NewEntry({ ledger, stock, stockList }: { ledger: LedgerData; stock: Map<string, StockGroup>; stockList: StockGroup[] }) {
  const { data: gauge } = useGauge();
  const { data: orders } = useOrders();
  const [f, setF] = useState<Form>(() => { const k = getPref<Kept>(PREF, { type: 'IN', shape: '', colour: 'WHITE' }); return { date: todayInput(), type: k.type, shape: k.shape, size: '', colour: k.colour || 'WHITE', pieces: '', carats: '', ref: '', notes: '' }; });
  const [manualCt, setManualCt] = useState(false);
  const [round, setRound] = useState(0); // bumps after each save so the type-ahead boxes start clean
  const [error, setError] = useState('');
  const [added, setAdded] = useState<number[]>([]);
  const sizeBox = useRef<HTMLDivElement>(null), shapeBox = useRef<HTMLDivElement>(null);
  const arrowed = useRef(false);
  const set = (p: Partial<Form>) => { setF(v => ({ ...v, ...p })); setError(''); };

  const shape = f.shape.trim().toUpperCase(), isRound = shape === 'ROUND';
  const colour = f.colour.trim().toUpperCase() || 'WHITE';
  const parsed = parseSize(f.size);
  const size = canonSize(shape, f.size);
  const sizeOk = parsed.L != null && (isRound || parsed.W != null);
  const pcs = f.pieces.trim() === '' ? NaN : Number(f.pieces);
  const hit = shape && sizeOk ? lookupGaugeBySize(gauge, shape, size) : null;
  const autoCt = hit && Number.isFinite(pcs) ? +(pcs * hit.caratPerStone).toFixed(3) : null;
  const caratsText = manualCt ? f.carats : autoCt != null ? String(autoCt) : '';
  const isAuto = !manualCt && autoCt != null;

  const sizes = useMemo(() => knownSizes(f.shape.trim().toUpperCase(), stockList, ledger.sizes), [f.shape, stockList, ledger.sizes]);

  const refs = useMemo<ComboOption[]>(() => (orders ?? []).filter(o => !isOrderClosed(o)).map(o => ({ value: o.orderId, hint: o.customerName, keywords: o.customerName })), [orders]);

  const current = shape && sizeOk ? stock.get(stockKey(shape, size, colour)) : undefined;
  const have = current?.netPcs ?? 0;
  const delta = Number.isFinite(pcs) ? (f.type === 'OUT' ? -pcs : pcs) : 0;
  const after = have + delta;

  // Focus when the form opens (desktop) and again after each save: the size box when a shape is already filled in, else the shape box.
  useEffect(() => {
    if (round === 0 && window.innerWidth < 768) return; // do not pop the phone keyboard open just for visiting the tab
    const t = setTimeout(() => {
      const shapeInput = shapeBox.current?.querySelector('input');
      (shapeInput?.value ? sizeBox.current?.querySelector('input') : shapeInput)?.focus();
    }, 30);
    return () => clearTimeout(t);
  }, [round]);

  const save = async () => {
    const carats = Number(caratsText);
    if (!f.date) return setError('Choose a date.');
    if (!shape) return setError('Choose a shape.');
    if (parsed.L == null) return setError('Enter the size in millimetres, like 1.20 or 5x3.');
    if (!isRound && parsed.W == null) return setError(`${shape} needs length and width, like 5x3.`);
    if (!Number.isInteger(pcs)) return setError('Enter the number of pieces.');
    if (f.type !== 'CORRECTION' && pcs < 1) return setError('Pieces must be at least 1.');
    if (caratsText.trim() === '' || !Number.isFinite(carats)) return setError('Enter the carat weight.');
    if (f.type !== 'CORRECTION' && carats < 0) return setError('Carats cannot be negative. Use a correction to take stock down.');
    if (f.type === 'CORRECTION' && pcs === 0 && carats === 0) return setError('A correction needs a difference in pieces or carats.');
    const entry: LedgerEntry = { id: newEntryId(), date: f.date, type: f.type, shape, size, colour, pieces: pcs, carats, ref: f.ref.trim() || undefined, notes: f.notes.trim() || undefined };
    // Clear the form at once so the next stone can be typed while this one is saved; put it back if saving fails.
    const typed = f, wasManual = manualCt;
    setAdded(l => [entry.id, ...l]);
    setPref<Kept>(PREF, { type: f.type, shape, colour });
    setF(v => ({ ...v, shape, colour, size: '', pieces: '', carats: '', ref: '', notes: '' }));
    setManualCt(false); setError(''); setRound(n => n + 1);
    try {
      await ledgerActions.add(entry);
      toast.success(`Saved ${f.type === 'OUT' ? 'out' : f.type === 'IN' ? 'in' : 'correction'}: ${fmtNum(pcs)} × ${shape} ${size}`);
    } catch (e) {
      toast.error(e);
      setAdded(l => l.filter(id => id !== entry.id));
      setF(typed); setManualCt(wasManual); setRound(n => n + 1);
    }
  };
  const undo = async (e: LedgerEntry) => {
    try { await ledgerActions.remove(e.id); setAdded(l => l.filter(id => id !== e.id)); toast.info('Entry removed'); } catch (err) { toast.error(err); }
  };
  const clear = () => { setF(v => ({ ...v, date: todayInput(), size: '', pieces: '', carats: '', ref: '', notes: '' })); setManualCt(false); setError(''); setRound(n => n + 1); };

  const today = todayInput();
  const list = useMemo(() => { const mine = new Set(added); return ledger.entries.filter(e => mine.has(e.id) || e.date === today).sort((a, b) => (mine.has(b.id) ? 1 : 0) - (mine.has(a.id) ? 1 : 0) || byNewest(a, b)); }, [ledger.entries, added, today]);

  return (
    <div className="space-y-4">
      <Card>
        <form onSubmit={e => { e.preventDefault(); void save(); }} noValidate>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <span className="label">Type</span>
              <Segmented<EntryType> value={f.type} onChange={type => set({ type })} options={[{ value: 'IN', label: 'In (received)' }, { value: 'OUT', label: 'Out (issued)' }, { value: 'CORRECTION', label: 'Correction' }]} />
            </div>
            <Field label="Date" className="w-40"><Input type="date" value={f.date} max="2100-12-31" onChange={e => set({ date: e.target.value })} /></Field>
            <p className="ml-auto hidden items-center gap-1.5 pb-2 text-xs text-ink-3 md:flex"><Kbd><CornerDownLeft className="h-3 w-3" /></Kbd> saves and keeps the form open for the next stone</p>
          </div>

          <div key={round} className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-6 lg:grid-cols-[1.2fr_1.2fr_1fr_0.8fr_1fr_1.1fr_1.6fr]">
            <Field label="Shape" required className="col-span-2 md:col-span-2 lg:col-span-1">
              <div ref={shapeBox}><ShapeInput value={f.shape} onChange={v => set({ shape: v })} /></div>
            </Field>
            <Field label="Size (mm)" required className="md:col-span-2 lg:col-span-1"
              hint={f.size.trim() ? (sizeOk ? <>Saved as <span className="code font-semibold text-ink" data-testid="canon-size">{size}</span></> : undefined) : isRound ? 'Diameter, e.g. 1.2' : 'Length x width, e.g. 5x3'}
              error={f.size.trim() && !sizeOk ? (parsed.L == null ? 'Not a size' : 'Add the width, e.g. 5x3') : undefined}>
              <div ref={sizeBox}
                onKeyDownCapture={e => {
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') arrowed.current = true;
                  else if (e.key !== 'Enter') arrowed.current = false;
                  else if (!arrowed.current) { e.preventDefault(); e.stopPropagation(); void save(); } // Enter saves what was typed; it only picks a suggestion after ↑ ↓
                  else arrowed.current = false;
                }}
                onBlur={() => { if (sizeOk && f.size !== size) setF(v => ({ ...v, size })); }}>
                <StoneSizeInput shape={shape} value={f.size} onChange={v => set({ size: v })} suggestions={sizes} invalid={!!f.size.trim() && !sizeOk} />
              </div>
            </Field>
            <Field label="Colour" className="md:col-span-2 lg:col-span-1"><ColourInput value={f.colour} onChange={v => set({ colour: v })} /></Field>
            <Field label="Pieces" required className="md:col-span-2 lg:col-span-1" hint={f.type === 'CORRECTION' ? 'Minus to reduce' : undefined}>
              <Input type="number" inputMode="numeric" step={1} min={f.type === 'CORRECTION' ? undefined : 1} className="num" value={f.pieces} placeholder="0" onChange={e => set({ pieces: e.target.value })} />
            </Field>
            <Field label="Carats" required className="md:col-span-2 lg:col-span-1"
              action={isAuto ? <span className="text-2xs font-semibold leading-4 text-brand">auto</span> : manualCt && autoCt != null ? <button type="button" className="text-2xs font-medium text-brand hover:underline" onClick={() => { setManualCt(false); set({ carats: '' }); }}>use auto {autoCt}</button> : undefined}
              hint={hit ? `${hit.caratPerStone} ct per stone${hit.isExact ? '' : ` (nearest gauge size ${hit.matchedSizeStr})`}` : shape && sizeOk ? 'Not in the gauge, type the weight' : undefined}>
              <Input type="number" inputMode="decimal" step="0.001" className="num" value={caratsText} placeholder="0.000"
                onChange={e => { if (e.target.value === '') { setManualCt(false); set({ carats: '' }); } else { setManualCt(true); set({ carats: e.target.value }); } }} />
            </Field>
            <Field label="Ref" className="md:col-span-2 lg:col-span-1" hint="Order or purchase no.">
              <Combobox value={f.ref} onChange={v => set({ ref: v })} options={refs} placeholder="ORD-012" transform={v => v.toUpperCase()} />
            </Field>
            <Field label="Notes" className="col-span-2 md:col-span-6 lg:col-span-1"><Input value={f.notes} placeholder="Optional" onChange={e => set({ notes: e.target.value })} /></Field>
          </div>

          {shape && sizeOk && (
            <div data-testid="stock-strip" className={cn('mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md px-3 py-2 text-sm', after < 0 ? 'bg-danger-soft text-danger' : 'bg-sunken text-ink-2')}>
              <span>In stock now: <span className="code font-semibold text-ink">{shape} {size}</span>{colour !== 'WHITE' && ` ${colour}`} <span className={cn('num font-semibold', have < 0 ? 'text-danger' : 'text-ink')}>{fmtNum(have)} pcs</span>{current ? <span className="num"> · {ct(current.netCt)} ct</span> : ' (no entries yet)'}</span>
              {delta !== 0 && <span>After this entry: <span className={cn('num font-semibold', after < 0 ? 'text-danger' : 'text-ink')}>{fmtNum(after)} pcs</span></span>}
              {after < 0 && <span className="flex items-center gap-1.5 font-medium"><AlertTriangle className="h-3.5 w-3.5" />{f.type === 'OUT' ? `Only ${fmtNum(have)} in stock. Saving will take this stone below zero.` : 'This takes the stone below zero.'}</span>}
            </div>
          )}
          {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
          <div className="mt-4 flex items-center gap-2">
            <Button type="submit" variant="primary">Save entry</Button>
            <Button variant="ghost" onClick={clear}>Clear</Button>
          </div>
        </form>
      </Card>

      <Card pad={false} className="overflow-hidden">
        <div className="px-4 pt-4"><SectionTitle count={list.length}>{added.length ? 'Just added and today' : 'Today’s entries'}</SectionTitle></div>
        {list.length === 0
          ? <p className="px-4 pb-4 text-sm text-ink-3">Nothing entered today yet.</p>
          : <EntriesTable entries={list} className="border-t border-line"
              action={added.length ? e => (added.includes(e.id) ? <Button size="xs" variant="ghost" icon={<Undo2 className="h-3 w-3" />} onClick={() => void undo(e)}>Undo</Button> : null) : undefined} />}
      </Card>
    </div>
  );
}
