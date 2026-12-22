'use client';
import { memo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtNum, type GaugeEntry } from '@/lib/domain';
import { IconButton, toast } from '@/components/ui';
import { entryLabel, fmtCarat, fmtMoney, fmtPcsPerCt, keyOf, sizeOf, stonePrice, up, type StockSum } from './lib';

export type SortKey = 'shape' | 'size' | 'carat' | 'rate' | 'price' | 'stock';
export type SortDir = 'asc' | 'desc';
export type GaugePatch = { caratPerStone: number } | { avgRatePerCt: number | null };

/** A number cell that turns into an input when clicked. Enter (or leaving the box) saves, Esc cancels. */
function EditCell({ value, shown, label, allowEmpty, prefix, onSave }:
  { value: number | null; shown: string; label: string; allowEmpty?: boolean; prefix?: string; onSave: (v: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const done = useRef(false);

  if (draft == null) {
    return (
      <button type="button" title={`Click to change ${label}`} aria-label={`${label}: ${shown}. Click to change.`}
        onClick={() => { done.current = false; setDraft(value == null ? '' : String(value)); }}
        className={cn('num -my-1 -mr-2 inline-flex h-6 min-w-16 cursor-text items-center justify-end rounded-md border border-transparent px-2 transition-colors hover:border-line-strong hover:bg-surface focus-visible:border-brand',
          value == null && 'text-ink-3')}>
        {shown}
      </button>
    );
  }
  const finish = (save: boolean) => {
    if (done.current) return;
    const text = draft.trim();
    if (!save) { done.current = true; setDraft(null); return; }
    const n = text === '' ? null : Number(text);
    const bad = n == null ? !allowEmpty : !Number.isFinite(n) || (allowEmpty ? n < 0 : n <= 0);
    if (bad) { toast.error(allowEmpty ? `Enter a number for ${label}` : `${label[0].toUpperCase()}${label.slice(1)} must be a number above zero`); return; }
    done.current = true; setDraft(null);
    if (n !== value) onSave(n);
  };
  return (
    <span className="relative -my-1.5 -mr-2 inline-flex items-center">
      {prefix && <span className="pointer-events-none absolute left-2 text-sm text-ink-3">{prefix}</span>}
      <input autoFocus value={draft} inputMode="decimal" aria-label={label} onFocus={e => e.target.select()}
        onChange={e => setDraft(e.target.value)}
        onBlur={() => { if (!done.current) { const t = draft.trim(); const n = Number(t); finish(t === '' ? !!allowEmpty : Number.isFinite(n) && (allowEmpty ? n >= 0 : n > 0)); } }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } }}
        className={cn('control control-sm num w-24 text-right', prefix && 'pl-5')} />
    </span>
  );
}

const Row = memo(function Row({ e, fancy, stock, flash, onSave, onDelete }:
  { e: GaugeEntry; fancy: boolean; stock?: StockSum; flash: boolean; onSave: (e: GaugeEntry, patch: GaugePatch) => void; onDelete: (e: GaugeEntry) => void }) {
  return (
    <tr id={`gauge-${e._id}`} className={cn('group', flash && '[&>td]:bg-brand-soft')}>
      {fancy && <td className="font-medium">{up(e.shape)}</td>}
      <td className="num font-medium">{sizeOf(e)}</td>
      <td className="r"><EditCell label="carat per stone" value={e.caratPerStone} shown={fmtCarat(e.caratPerStone)} onSave={v => v != null && onSave(e, { caratPerStone: v })} /></td>
      <td className="r !text-ink-2">{fmtPcsPerCt(e.caratPerStone)}</td>
      <td className="r"><EditCell label="rate per carat" allowEmpty prefix="₹" value={e.avgRatePerCt} shown={e.avgRatePerCt != null ? fmtMoney(e.avgRatePerCt) : 'Add'} onSave={v => onSave(e, { avgRatePerCt: v })} /></td>
      <td className={cn('r', e.avgRatePerCt == null ? '!text-ink-3' : '!text-ink-2')}>{fmtMoney(stonePrice(e.caratPerStone, e.avgRatePerCt))}</td>
      <td className="r" title={stock?.colours.length ? stock.colours.map(c => `${c.colour}: ${c.pcs}`).join(' · ') : undefined}>
        {stock && stock.pcs !== 0 ? <span className={cn('font-medium', stock.pcs < 0 && 'text-danger')}>{fmtNum(stock.pcs)}</span> : <span className="text-ink-3">—</span>}
      </td>
      <td className="w-10 !px-1.5 text-right">
        <IconButton label={`Delete ${entryLabel(e)}`} variant="danger-ghost" size="xs" className="-my-1 opacity-60 group-hover:opacity-100 md:opacity-0 md:focus-visible:opacity-100" onClick={() => onDelete(e)}><Trash2 className="h-3.5 w-3.5" /></IconButton>
      </td>
    </tr>
  );
});

function Th({ k, children, right, sort, dir, onSort }: { k: SortKey; children: React.ReactNode; right?: boolean; sort: SortKey; dir: SortDir; onSort: (k: SortKey) => void }) {
  return (
    <th className={right ? 'r' : undefined} aria-sort={sort === k ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => onSort(k)} className={cn('inline-flex items-center gap-1 uppercase tracking-[0.06em] hover:text-ink', sort === k && 'text-ink')}>
        {children}
        {sort === k ? (dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ChevronsUpDown className="h-3 w-3 opacity-40" />}
      </button>
    </th>
  );
}

export function GaugeTable({ rows, fancy, stock, sort, dir, flashId, onSort, onSave, onDelete }: {
  rows: GaugeEntry[]; fancy: boolean; stock: Map<string, StockSum>; sort: SortKey; dir: SortDir; flashId: string | null;
  onSort: (k: SortKey) => void; onSave: (e: GaugeEntry, patch: GaugePatch) => void; onDelete: (e: GaugeEntry) => void;
}) {
  const th = { sort, dir, onSort };
  return (
    <div className="overflow-x-auto">
      <table className={cn('table', fancy ? 'min-w-[680px]' : 'min-w-[600px]')}>
        <thead>
          <tr>
            {fancy && <Th {...th} k="shape">Shape</Th>}
            <Th {...th} k="size">{fancy ? 'Size (mm)' : 'Diameter (mm)'}</Th>
            <Th {...th} k="carat" right>Carat / stone</Th>
            <th className="r">Stones / ct</th>
            <Th {...th} k="rate" right>Rate / ct</Th>
            <Th {...th} k="price" right>Price / stone</Th>
            <Th {...th} k="stock" right>In stock (pcs)</Th>
            <th className="w-10" />
          </tr>
        </thead>
        <tbody>
          {rows.map(e => <Row key={e._id} e={e} fancy={fancy} stock={stock.get(keyOf(e))} flash={flashId === e._id} onSave={onSave} onDelete={onDelete} />)}
        </tbody>
      </table>
    </div>
  );
}
