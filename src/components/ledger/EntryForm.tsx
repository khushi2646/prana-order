'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CornerDownLeft, Pin, PinOff, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/cn';
import { getPref, setPref, useGauge, useOrders } from '@/lib/client';
import { canonSize, fmtNum, isOrderClosed, lookupGaugeBySize, parseSize, stockKey, todayInput, type LedgerData, type LedgerEntry, type StockGroup } from '@/lib/domain';
import { Button, Combobox, Field, Input, Kbd, Segmented, Tip, toast, type ComboOption } from '@/components/kit';
import { Toggle } from '@/components/ui/toggle';
import { ColourInput, ShapeInput, StoneSizeInput } from '@/components/domain';
import { ct, ledgerActions, newEntryId, type EntryType } from './shared';

interface Form { date: string; type: EntryType; shape: string; size: string; colour: string; pieces: string; carats: string; ref: string; notes: string }
interface Kept { type: EntryType; shape: string; colour: string; keepRef?: boolean; ref?: string }
export interface EntryPreset { type?: EntryType; shape?: string; size?: string; colour?: string }
const PREF = 'ledger.entry';

/** Sizes worth suggesting for a shape: every size that has ledger entries, plus the saved sizes list (which is not per shape). */
function knownSizes(shape: string, stockList: StockGroup[], saved: string[] = []): string[] {
  if (!shape) return [];
  const round = shape === 'ROUND', out = new Set<string>();
  for (const g of stockList) if (g.shape === shape && parseSize(g.size).L != null) out.add(g.size);
  for (const s of saved) { const p = parseSize(s); if (p.L == null) continue; if (round ? (p.W == null || p.W === p.L) : p.W != null) out.add(canonSize(shape, s)); }
  return [...out].sort((a, b) => parseFloat(a) - parseFloat(b) || a.localeCompare(b));
}

/**
 * The entry form: one row of fields on a wide screen, a live line underneath saying exactly what will be saved
 * (standard size, weight from the gauge, stock before and after). Enter saves and the form is ready for the next stone.
 */
export function EntryForm({ ledger, stock, stockList, preset, onSaved, onFailed }: {
  ledger: LedgerData; stock: Map<string, StockGroup>; stockList: StockGroup[]; preset?: EntryPreset;
  onSaved: (e: LedgerEntry) => void; onFailed: (id: number) => void;
}) {
  const { data: gauge } = useGauge();
  const { data: orders } = useOrders();
  const [keepRef, setKeepRef] = useState(() => !!getPref<Kept>(PREF, { type: 'IN', shape: '', colour: 'WHITE' }).keepRef);
  const [f, setF] = useState<Form>(() => {
    const k = getPref<Kept>(PREF, { type: 'IN', shape: '', colour: 'WHITE' });
    return { date: todayInput(), type: preset?.type ?? k.type, shape: preset?.shape ?? k.shape, size: preset?.size ?? '', colour: preset?.colour ?? (k.colour || 'WHITE'), pieces: '', carats: '', ref: k.keepRef ? k.ref ?? '' : '', notes: '' };
  });
  const [manualCt, setManualCt] = useState(false);
  const [round, setRound] = useState(0); // bumps after each save so the type-ahead boxes start clean
  const [error, setError] = useState('');
  const sizeBox = useRef<HTMLDivElement>(null), shapeBox = useRef<HTMLDivElement>(null), piecesBox = useRef<HTMLInputElement>(null);
  const arrowed = useRef(false);
  const live = useRef(0); // the round the fields on screen belong to: a late tidy-up from a size box that was already cleared is ignored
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
  const cts = Number(caratsText);

  const sizes = useMemo(() => knownSizes(f.shape.trim().toUpperCase(), stockList, ledger.sizes), [f.shape, stockList, ledger.sizes]);
  const refs = useMemo<ComboOption[]>(() => (orders ?? []).filter(o => !isOrderClosed(o)).map(o => ({ value: o.orderId, hint: o.customerName, keywords: o.customerName })), [orders]);

  const current = shape && sizeOk ? stock.get(stockKey(shape, size, colour)) : undefined;
  const have = current?.netPcs ?? 0, haveCt = current?.netCt ?? 0;
  const delta = Number.isFinite(pcs) ? (f.type === 'OUT' ? -pcs : pcs) : 0;
  const deltaCt = caratsText.trim() !== '' && Number.isFinite(cts) ? (f.type === 'OUT' ? -cts : cts) : 0;
  const after = have + delta;

  // Focus when the form opens (desktop) and again after each save: pieces when the stone is already filled in, the size box when only the shape is, else the shape box.
  useEffect(() => {
    if (round === 0 && window.innerWidth < 768) return; // do not pop the phone keyboard open just for opening the form
    const t = setTimeout(() => {
      const shapeInput = shapeBox.current?.querySelector('input'), sizeInput = sizeBox.current?.querySelector('input');
      (!shapeInput?.value ? shapeInput : !sizeInput?.value ? sizeInput : piecesBox.current)?.focus();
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
    onSaved(entry);
    setPref<Kept>(PREF, { type: f.type, shape, colour, keepRef, ref: keepRef ? f.ref.trim() : '' });
    setF(v => ({ ...v, shape, colour, size: '', pieces: '', carats: '', ref: keepRef ? v.ref.trim() : '', notes: '' }));
    setManualCt(false); setError(''); setRound(n => n + 1); live.current += 1;
    try {
      await ledgerActions.add(entry);
      toast.success(`Saved ${f.type === 'OUT' ? 'out' : f.type === 'IN' ? 'in' : 'correction'}: ${fmtNum(pcs)} × ${shape} ${size}`);
    } catch (e) {
      toast.error(e);
      onFailed(entry.id);
      setF(typed); setManualCt(wasManual); setRound(n => n + 1); live.current += 1;
    }
  };
  const toggleKeep = () => { const next = !keepRef; setKeepRef(next); setPref<Kept>(PREF, { ...getPref<Kept>(PREF, { type: f.type, shape, colour }), keepRef: next, ref: next ? f.ref.trim() : '' }); };

  const sizeBad = !!f.size.trim() && !sizeOk;
  const below = shape && sizeOk && after < 0;
  return (
    <form onSubmit={e => { e.preventDefault(); void save(); }} noValidate data-testid="entry-form">
      <div key={round} className="grid grid-cols-2 items-end gap-x-2 gap-y-3 p-4 pb-3 sm:grid-cols-4 xl:grid-cols-[auto_126px_minmax(0,1.15fr)_minmax(0,1.15fr)_minmax(0,0.95fr)_70px_98px_minmax(0,1fr)_minmax(0,1fr)_auto]">
        <Field label="Type" group className="col-span-2 xl:col-span-1">
          <Segmented<EntryType> value={f.type} onChange={type => set({ type })} className="w-full [&>button]:flex-1 xl:w-auto xl:[&>button]:flex-none"
            options={[{ value: 'IN', label: 'In' }, { value: 'OUT', label: 'Out' }, { value: 'CORRECTION', label: 'Correction' }]} />
        </Field>
        <Field label="Date"><Input type="date" aria-label="Date" value={f.date} max="2100-12-31" onChange={e => set({ date: e.target.value })} /></Field>
        <Field label="Shape" required>
          <div ref={shapeBox}><ShapeInput value={f.shape} onChange={v => set({ shape: v })} /></div>
        </Field>
        <Field label="Size (mm)" required>
          <div ref={sizeBox}
            onKeyDownCapture={e => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') arrowed.current = true;
              else if (e.key !== 'Enter') arrowed.current = false;
              else if (!arrowed.current) { e.preventDefault(); e.stopPropagation(); void save(); } // Enter saves what was typed; it only picks a suggestion after ↑ ↓
              else arrowed.current = false;
            }}
            onBlur={() => { if (sizeOk && f.size !== size) setF(v => ({ ...v, size })); }}>
            <StoneSizeInput shape={shape} value={f.size} onChange={(r => (v: string) => { if (live.current === r) set({ size: v }); })(round)} suggestions={sizes} invalid={sizeBad} placeholder={isRound ? '1.2' : '5x3'} />
          </div>
        </Field>
        <Field label="Colour"><ColourInput value={f.colour} onChange={v => set({ colour: v })} /></Field>
        <Field label="Pieces" required>
          <Input ref={piecesBox} type="number" inputMode="numeric" step={1} min={f.type === 'CORRECTION' ? undefined : 1} className="num" value={f.pieces} placeholder={f.type === 'CORRECTION' ? '±0' : '0'} onChange={e => set({ pieces: e.target.value })} />
        </Field>
        <Field label="Carats" required>
          <Input type="number" inputMode="decimal" step="0.001" className="num" value={caratsText} placeholder="0.000"
            suffix={isAuto ? <span className="text-2xs" title="Worked out from the gauge. Type to change it.">auto</span>
              : manualCt && autoCt != null ? <Button variant="ghost" size="xs" title={`Use the gauge weight, ${autoCt} ct`} className="-mr-1 h-5 px-1 text-2xs underline underline-offset-2" onClick={() => { setManualCt(false); set({ carats: '' }); }}>auto</Button> : <span />}
            onChange={e => { if (e.target.value === '') { setManualCt(false); set({ carats: '' }); } else { setManualCt(true); set({ carats: e.target.value }); } }} />
        </Field>
        <Field label="Ref"
          action={<Tip label={keepRef ? 'Ref is kept for the next stone. Click to clear it after each save.' : 'Keep this ref for the next stone (handy for a parcel).'}>
            <Toggle size="sm" pressed={keepRef} onPressedChange={toggleKeep} aria-label="Keep ref for the next stone" className={cn('-my-1 size-5 min-w-0 rounded-sm p-0 hover:bg-transparent aria-pressed:bg-transparent', keepRef ? 'text-ink' : 'text-ink-3 hover:text-ink')}>{keepRef ? <Pin className="size-3" /> : <PinOff className="size-3" />}</Toggle>
          </Tip>}>
          <Combobox value={f.ref} onChange={v => set({ ref: v })} options={refs} placeholder="ORD-012" transform={v => v.toUpperCase()} />
        </Field>
        <Field label="Notes" className="sm:col-span-2 xl:col-span-1"><Input value={f.notes} placeholder="Optional" onChange={e => set({ notes: e.target.value })} /></Field>
        <Button type="submit" variant="primary" className="col-span-2 sm:col-span-1">Save</Button>
      </div>

      {/* What will be saved, and what it does to stock */}
      <div className={cn('flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 rounded-b-lg border-t border-line px-4 py-2 text-xs', below ? 'bg-danger-soft/60' : 'bg-sunken/50')}>
        {error ? <span role="alert" className="font-medium text-danger">{error}</span>
          : sizeBad ? <span className="text-danger">{parsed.L == null ? 'That is not a size. Type millimetres, like 1.2 or 5x3.' : `${shape || 'This shape'} needs length and width, like 5x3.`}</span>
          : !(shape && sizeOk) ? <span className="text-ink-3">{!shape ? 'Start with the shape.' : isRound ? 'Round takes one number, the diameter: 1.2 is saved as 1.20.' : 'Type length and width either way round: 3x5 is saved as 5.00X3.00.'}</span>
          : (
            <>
              <span className="flex items-center gap-1.5 text-ink-3">Saves as
                <span className="rounded border border-line bg-surface px-1.5 py-0.5 text-ink"><span className="font-medium">{shape}</span> <span className="code num font-medium" data-testid="canon-size">{size}</span>{colour !== 'WHITE' && <span className="text-ink-2"> · {colour}</span>}</span>
              </span>
              <span className="text-ink-3">{hit ? <><span className="num text-ink-2">{hit.caratPerStone} ct</span> a stone{hit.isExact ? '' : <> (nearest gauge size <span className="code">{hit.matchedSizeStr}</span>)</>}</> : 'Not in the gauge, type the weight'}</span>
              <span data-testid="stock-strip" className="flex flex-wrap items-center gap-x-1.5 text-ink-3">
                In stock <span className={cn('num font-medium', have < 0 ? 'text-danger' : 'text-ink')}>{fmtNum(have)} pcs</span>
                {current ? <span className="num">· {ct(haveCt)} ct</span> : <span>(no entries yet)</span>}
                {delta !== 0 && <><ArrowRight className="h-3 w-3" /><span className={cn('num font-semibold', after < 0 ? 'text-danger' : 'text-ink')}>{fmtNum(after)} pcs</span><span className="num">· {ct(haveCt + deltaCt)} ct</span></>}
                {below && <span className="ml-1 flex items-center gap-1 font-medium text-danger"><TriangleAlert className="h-3.5 w-3.5" />{f.type === 'OUT' ? `Only ${fmtNum(have)} in stock. Saving takes this stone below zero.` : 'This takes the stone below zero.'}</span>}
              </span>
            </>
          )}
        <span className="ml-auto hidden items-center gap-1.5 text-ink-3 lg:flex"><Kbd><CornerDownLeft className="h-3 w-3" /></Kbd> saves, form stays ready</span>
      </div>
    </form>
  );
}
