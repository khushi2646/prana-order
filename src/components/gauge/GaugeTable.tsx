'use client';
import { memo, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtINR, fmtNum, type GaugeEntry } from '@/lib/domain';
import { Button, IconButton, Input, Tip, toast } from '@/components/kit';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { entryLabel, fmtCarat, fmtMoney, fmtPcsPerCt, keyOf, sizeOf, stockValue, stonePrice, up, type StockSum } from './lib';

export type SortKey = 'shape' | 'size' | 'carat' | 'rate' | 'price' | 'stock' | 'value';
export type SortDir = 'asc' | 'desc';
export type GaugePatch = { caratPerStone: number } | { avgRatePerCt: number | null };
type Field = 'c' | 'r';

/** Put the keyboard on one editable cell (row number in the current order + which field). */
function focusCell(row: number, field: Field) {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-gcell="${row}-${field}"]`)?.focus());
}

/**
 * A number cell that works like a spreadsheet cell. Click it, press Enter, or just start typing to change it.
 * Enter saves and moves down, Tab saves and moves on, the up and down arrows save and move, Esc puts the old value back.
 */
function EditCell({ row, field, per, value, shown, label, allowEmpty, empty, onSave }:
  { row: number; field: Field; per: number; value: number | null; shown: string; label: string; allowEmpty?: boolean; empty?: boolean; onSave: (v: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const typed = useRef(false); // started by typing: put the caret at the end instead of selecting everything
  const done = useRef(false);

  const move = (dRow: number, dField: -1 | 0 | 1) => {
    if (dField === 0) return focusCell(row + dRow, field);
    // Sideways: carat <-> rate, then across to the neighbouring block of columns.
    if (dField === 1) return field === 'c' ? focusCell(row, 'r') : focusCell(row + per, 'c');
    return field === 'r' ? focusCell(row, 'c') : focusCell(row - per, 'r');
  };
  const next = (back: boolean) => (back ? (field === 'r' ? focusCell(row, 'c') : focusCell(row - 1, 'r')) : field === 'c' ? focusCell(row, 'r') : focusCell(row + 1, 'c'));
  const valid = (text: string) => { const n = Number(text); return text === '' ? !!allowEmpty : Number.isFinite(n) && (allowEmpty ? n >= 0 : n > 0); };

  if (draft == null) {
    const start = (text: string, byTyping: boolean) => { done.current = false; typed.current = byTyping; setDraft(text); };
    return (
      <Button variant="ghost" size="xs" data-gcell={`${row}-${field}`} aria-label={`${label}: ${empty ? 'none' : shown}. Press Enter to change.`}
        onClick={() => start(value == null ? '' : String(value), false)}
        onKeyDown={e => {
          if (e.metaKey || e.ctrlKey || e.altKey) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); move(1, 0); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1, 0); }
          else if (e.key === 'ArrowRight') { e.preventDefault(); move(0, 1); }
          else if (e.key === 'ArrowLeft') { e.preventDefault(); move(0, -1); }
          else if (e.key === 'F2') { e.preventDefault(); start(value == null ? '' : String(value), true); }
          else if (/^[0-9.]$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); start(e.key, true); }
          else if ((e.key === 'Backspace' || e.key === 'Delete') && allowEmpty) { e.preventDefault(); start('', true); }
        }}
        className={cn('num h-6 w-full cursor-text justify-end rounded-md border border-transparent px-1.5 text-sm font-normal text-foreground',
          'group-hover/row:border-border hover:border-ink-3! hover:bg-card focus-visible:border-foreground! focus-visible:bg-card', empty && 'text-muted-foreground')}>
        {empty ? <><span className="group-hover/row:hidden">—</span><span className="hidden text-xs group-hover/row:inline">Add</span></> : shown}
      </Button>
    );
  }

  /** Returns true when the cell is closed (saved or cancelled), false when the value is not acceptable. */
  const finish = (save: boolean) => {
    if (done.current) return true;
    if (!save) { done.current = true; setDraft(null); return true; }
    const text = draft.trim();
    if (!valid(text)) { toast.error(allowEmpty ? `Enter a number for ${label}` : `${label[0].toUpperCase()}${label.slice(1)} must be a number above zero`); return false; }
    done.current = true; setDraft(null);
    const n = text === '' ? null : Number(text);
    if (n !== value) onSave(n);
    return true;
  };
  return (
    <Input size="sm" autoFocus value={draft} inputMode="decimal" aria-label={label} data-gedit={`${row}-${field}`}
      onFocus={e => { if (typed.current) e.target.setSelectionRange(draft.length, draft.length); else e.target.select(); }}
      onChange={e => setDraft(e.target.value)}
      onBlur={() => { if (!done.current) finish(valid(draft.trim())); }}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); if (finish(true)) move(e.shiftKey ? -1 : 1, 0); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); focusCell(row, field); }
        else if (e.key === 'Tab') { e.preventDefault(); if (finish(true)) next(e.shiftKey); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (finish(true)) move(e.key === 'ArrowDown' ? 1 : -1, 0); }
      }}
      className="num h-6 rounded-md border-foreground bg-card px-1.5 text-right dark:bg-card" />
  );
}

const TD = 'h-[30px] px-1 py-0';
const TH = 'h-8 px-1 text-xs font-medium text-muted-foreground';
const Row = memo(function Row({ e, row, per, shapeTag, round, stock, odd, flash, last, onSave, onDelete }: {
  e: GaugeEntry; row: number; per: number; shapeTag: boolean; round: boolean; stock?: StockSum; odd?: string; flash: boolean; last: boolean;
  onSave: (e: GaugeEntry, patch: GaugePatch) => void; onDelete: (e: GaugeEntry) => void;
}) {
  const price = stonePrice(e.caratPerStone, e.avgRatePerCt), value = stockValue(e, stock), pcs = stock?.pcs ?? 0;
  const td = TD;
  return (
    <TableRow id={`gauge-${e._id}`} className={cn('group/row', last && 'border-b-0', flash && 'bg-info-soft hover:bg-info-soft')}>
      <TableCell className={cn(td, 'num whitespace-nowrap pl-4 text-sm font-medium text-ink max-md:pl-3')}>
        {sizeOf(e)}{shapeTag && <span className="ml-2 font-sans text-2xs font-normal text-muted-foreground max-sm:ml-0 max-sm:block max-sm:max-w-20 max-sm:truncate max-sm:leading-3">{up(e.shape)}</span>}
      </TableCell>
      <TableCell className={td}>
        <span className="flex items-center justify-end gap-0.5">
          {odd && <Tip label={odd}><span tabIndex={0} aria-label={odd} className="flex h-5 w-4 shrink-0 items-center justify-center rounded-sm text-warn"><TriangleAlert className="size-3" /></span></Tip>}
          <span className="block min-w-[60px] shrink-0"><EditCell row={row} field="c" per={per} label="carat per stone" value={e.caratPerStone} shown={fmtCarat(e.caratPerStone)} onSave={v => v != null && onSave(e, { caratPerStone: v })} /></span>
        </span>
      </TableCell>
      {round && <TableCell className={cn(td, 'num hidden text-right text-sm text-ink-3 sm:table-cell')}>{fmtPcsPerCt(e.caratPerStone)}</TableCell>}
      <TableCell className={td}>
        <span className="ml-auto block w-max min-w-[66px]"><EditCell row={row} field="r" per={per} label="rate per carat" allowEmpty empty={e.avgRatePerCt == null} value={e.avgRatePerCt} shown={fmtMoney(e.avgRatePerCt)} onSave={v => onSave(e, { avgRatePerCt: v })} /></span>
      </TableCell>
      <TableCell className={cn(td, 'num hidden text-right text-sm sm:table-cell', price == null ? 'text-ink-3/50' : 'text-ink-2')}>{fmtMoney(price)}</TableCell>
      <TableCell className={cn(td, 'num text-right text-sm')} title={stock?.colours.length ? stock.colours.map(c => `${c.colour}: ${fmtNum(c.pcs)}`).join(' · ') : undefined}>
        {pcs !== 0 ? <span className={cn('font-medium', pcs < 0 ? 'text-danger' : 'text-ink')}>{fmtNum(pcs)}</span> : <span className="text-ink-3/50">—</span>}
      </TableCell>
      <TableCell className={cn(td, 'num hidden text-right text-sm sm:table-cell', value == null ? 'text-ink-3/50' : 'text-ink-2')}
        title={value == null && pcs > 0 ? 'Add a rate to see what this stock is worth' : undefined}>{value != null ? fmtINR(value) : '—'}</TableCell>
      <TableCell className={cn(td, 'w-7 px-0 text-right')}>
        <IconButton label={`Delete ${entryLabel(e)}`} variant="danger-ghost" size="xs" onClick={() => onDelete(e)}
          className="text-muted-foreground opacity-50 group-hover/row:opacity-100 focus-visible:opacity-100 md:opacity-0">
          <Trash2 className="size-3.5" />
        </IconButton>
      </TableCell>
    </TableRow>
  );
});

function SortButton({ k, children, edit, sort, dir, onSort }: { k: SortKey; children: React.ReactNode; edit?: boolean; sort: SortKey; dir: SortDir; onSort: (k: SortKey) => void }) {
  const on = sort === k;
  return (
    <Button variant="ghost" size="xs" onClick={() => onSort(k)} title={edit ? 'Click a value in this column to change it' : `Sort by ${k}`}
      className={cn('-mx-1 h-6 gap-1 px-1 text-xs font-medium text-muted-foreground hover:bg-transparent hover:text-foreground', on && 'text-foreground')}>
      {edit && <Pencil className="size-2.5 opacity-60" />}
      {children}
      {on && (dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
    </Button>
  );
}
function Th({ k, children, right, edit, phone = true, sort, dir, onSort }:
  { k: SortKey; children: React.ReactNode; right?: boolean; edit?: boolean; phone?: boolean; sort: SortKey; dir: SortDir; onSort: (k: SortKey) => void }) {
  return (
    <TableHead aria-sort={sort === k ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}
      className={cn(TH, right && 'text-right', edit && 'pr-2.5', !phone && 'hidden sm:table-cell')}>
      <SortButton k={k} edit={edit} sort={sort} dir={dir} onSort={onSort}>{children}</SortButton>
    </TableHead>
  );
}

/**
 * The gauge as a dense sheet. On a wide screen the list is laid out in two or three blocks side by side
 * (reading down the first, then the next), so a whole shape fits without scrolling.
 */
export function GaugeTable({ rows, showShape, round, stock, odd, sort, dir, flashId, onSort, onSave, onDelete }: {
  rows: GaugeEntry[]; showShape: boolean; round: boolean; stock: Map<string, StockSum>; odd: Map<string, string>; sort: SortKey; dir: SortDir; flashId: string | null;
  onSort: (k: SortKey) => void; onSave: (e: GaugeEntry, patch: GaugePatch) => void; onDelete: (e: GaugeEntry) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([r]) => setWidth(Math.round(r.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const grouped = showShape && sort === 'shape';
  const min = round ? 560 : showShape && !grouped ? 500 : 430;
  const blocks = Math.max(1, Math.min(3, Math.floor(width / min), Math.ceil(rows.length / 10)));
  const th = { sort, dir, onSort };
  const cols = round ? 8 : 7;

  // What each block shows: the rows in order, with a heading wherever the shape changes when every shape is listed together.
  type Item = { head: string; n: number; more: boolean } | { e: GaugeEntry; row: number };
  const items: Item[] = [];
  const count = new Map<string, number>();
  if (grouped) for (const e of rows) count.set(up(e.shape), (count.get(up(e.shape)) ?? 0) + 1);
  rows.forEach((e, row) => {
    if (grouped && (row === 0 || up(rows[row - 1].shape) !== up(e.shape))) items.push({ head: up(e.shape), n: count.get(up(e.shape)) ?? 0, more: false });
    items.push({ e, row });
  });
  const perBlock = Math.ceil(items.length / blocks);
  const per = Math.ceil(rows.length / blocks);

  return (
    <div ref={box} className="grid min-w-0" style={{ gridTemplateColumns: `repeat(${blocks}, minmax(0, 1fr))` }}>
      {Array.from({ length: blocks }, (_, b) => {
        const part = items.slice(b * perBlock, (b + 1) * perBlock);
        const first = part[0];
        if (grouped && first && 'e' in first) part.unshift({ head: up(first.e.shape), n: count.get(up(first.e.shape)) ?? 0, more: true });
        return (
          <div key={b} className={cn('min-w-0', b > 0 && 'border-l border-line')}>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={cn(TH, 'pl-4 max-md:pl-3')}>
                    <span className="flex items-center gap-2">
                      {showShape && <SortButton {...th} k="shape">Shape</SortButton>}
                      <SortButton {...th} k="size">{round ? 'Diameter' : 'Size'}{!showShape && <span className="font-normal"> mm</span>}</SortButton>
                    </span>
                  </TableHead>
                  <Th {...th} k="carat" right edit>Ct / stone</Th>
                  {round && <TableHead className={cn(TH, 'hidden text-right sm:table-cell')}>Stones / ct</TableHead>}
                  <Th {...th} k="rate" right edit>Rate / ct</Th>
                  <Th {...th} k="price" right phone={false}>Per stone</Th>
                  <Th {...th} k="stock" right>Stock</Th>
                  <Th {...th} k="value" right phone={false}>Value</Th>
                  <TableHead className="h-8 w-7 px-0" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {part.map((it, i) => 'head' in it
                  ? <TableRow key={`h-${it.head}-${i}`} className="bg-muted/60 hover:bg-muted/60"><TableHead colSpan={cols} scope="colgroup" className="h-7 px-4 text-xs font-semibold max-md:px-3">{it.head}<span className="num ml-2 font-normal text-muted-foreground">{it.more ? 'continued' : it.n}</span></TableHead></TableRow>
                  : <Row key={it.e._id} e={it.e} row={it.row} per={per} shapeTag={showShape && !grouped} round={round} stock={stock.get(keyOf(it.e))} odd={odd.get(it.e._id)} flash={flashId === it.e._id}
                      last={i === part.length - 1 && part.length >= perBlock} onSave={onSave} onDelete={onDelete} />)}
              </TableBody>
            </Table>
          </div>
        );
      })}
    </div>
  );
}
