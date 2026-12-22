'use client';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Download, LayoutGrid, PencilLine, Rows3, Search } from 'lucide-react';
import { cn } from '@/lib/cn';
import { downloadCsv, fmtNum, parseSize, plural, todayInput, type StockGroup } from '@/lib/domain';
import { Button, Card, Chip, EmptyState, Input, Segmented, Select } from '@/components/kit';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CorrectionModal } from './StoneHistory';
import { LeftBar, R, STATE_LABEL, TD, TH, ct, inr, stockState, stoneId, useValuer, type Patch, type StockState } from './shared';

type View = 'group' | 'table';
type SortKey = 'shape' | 'size' | 'in' | 'out' | 'net' | 'ct' | 'value';
const STATES: { value: string; label: string; match: (s: StockState) => boolean }[] = [
  { value: '', label: 'All', match: () => true },
  { value: 'in', label: 'In stock', match: s => s === 'ok' || s === 'low' },
  { value: 'attn', label: 'Needs attention', match: s => s !== 'ok' },
  { value: 'low', label: 'Low', match: s => s === 'low' },
  { value: 'zero', label: 'None left', match: s => s === 'zero' },
  { value: 'neg', label: 'Below zero', match: s => s === 'negative' },
];
const sizeNum = (s: string) => { const p = parseSize(s); return (p.L ?? 0) * 1000 + (p.W ?? 0); };
const sum = (list: StockGroup[]): StockGroup => list.reduce((a, g) => ({ ...a, inPcs: a.inPcs + g.inPcs, outPcs: a.outPcs + g.outPcs, netPcs: a.netPcs + g.netPcs, inCt: a.inCt + g.inCt, outCt: a.outCt + g.outCt, netCt: a.netCt + g.netCt }),
  { shape: list[0]?.shape ?? '', size: list[0]?.size ?? '', colour: '', inPcs: 0, outPcs: 0, netPcs: 0, inCt: 0, outCt: 0, netCt: 0 });

function Flag({ state }: { state: StockState }) {
  if (state === 'ok') return null;
  return <span className={cn('whitespace-nowrap text-2xs font-medium', state === 'negative' ? 'text-danger' : state === 'low' ? 'text-warn' : 'text-ink-3')}>{STATE_LABEL[state]}</span>;
}
const pcsTone = (s: StockState) => (s === 'negative' ? 'text-danger' : s === 'zero' ? 'text-ink-3' : 'text-ink');

/** Density of the per-shape tables: 32px header, 36px rows. */
const GH = 'h-8 px-2 text-xs font-medium text-ink-3';
const GD = 'h-9 px-2 py-0';

export function Stock({ stockList, get, set, openStone }: { stockList: StockGroup[]; get: (k: string) => string; set: (patch: Patch) => void; openStone: (id: string) => void }) {
  const shape = get('sshape'), state = get('sstate') || (get('zero') === 'hide' ? 'in' : ''), view: View = get('sview') === 'table' ? 'table' : 'group';
  const sortParam = get('ssort'), sortKey = (sortParam.replace(/^-/, '') || 'shape') as SortKey, desc = sortParam.startsWith('-');
  const [text, setText] = useState(() => get('sq'));
  const [target, setTarget] = useState<StockGroup | null>(null);
  const valuer = useValuer();

  const shapes = useMemo(() => { const m = new Map<string, number>(); for (const g of stockList) m.set(g.shape, (m.get(g.shape) ?? 0) + 1); return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])); }, [stockList]);
  // Search and state apply first, so the shape chips can show how many sizes each shape has in the current view.
  const matched = useMemo(() => {
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean), st = STATES.find(s => s.value === state) ?? STATES[0];
    return stockList.filter(g => st.match(stockState(g)) && words.every(w => `${g.shape} ${g.size} ${g.colour}`.toLowerCase().includes(w)));
  }, [stockList, state, text]);
  const rows = useMemo(() => (shape ? matched.filter(g => g.shape === shape) : matched), [matched, shape]);
  const t = useMemo(() => sum(rows), [rows]);
  const worth = useMemo(() => valuer.total(rows), [valuer, rows]);
  const flagged = useMemo(() => rows.filter(g => stockState(g) !== 'ok').length, [rows]);

  const groups = useMemo(() => {
    const m = new Map<string, StockGroup[]>();
    for (const g of rows) { const l = m.get(g.shape); if (l) l.push(g); else m.set(g.shape, [g]); }
    return [...m.entries()].map(([name, list]) => {
      const colours = [...new Set(list.map(g => g.colour))].sort((a, b) => (a === 'WHITE' ? -1 : b === 'WHITE' ? 1 : a.localeCompare(b)));
      const sizes = [...new Set(list.map(g => g.size))].sort((a, b) => sizeNum(a) - sizeNum(b) || a.localeCompare(b));
      return { name, list, colours, sizes: sizes.map(size => ({ size, cells: new Map(list.filter(g => g.size === size).map(g => [g.colour, g])) })) };
    });
  }, [rows]);

  const sorted = useMemo(() => {
    const val = (g: StockGroup) => valuer.value(g)?.amount ?? -1;
    const cmp: Record<SortKey, (a: StockGroup, b: StockGroup) => number> = {
      shape: (a, b) => a.shape.localeCompare(b.shape) || sizeNum(a.size) - sizeNum(b.size), size: (a, b) => sizeNum(a.size) - sizeNum(b.size) || a.shape.localeCompare(b.shape),
      in: (a, b) => a.inPcs - b.inPcs, out: (a, b) => a.outPcs - b.outPcs, net: (a, b) => a.netPcs - b.netPcs, ct: (a, b) => a.netCt - b.netCt, value: (a, b) => val(a) - val(b),
    };
    const f = cmp[sortKey] ?? cmp.shape;
    return [...rows].sort((a, b) => (desc ? -f(a, b) : f(a, b)));
  }, [rows, sortKey, desc, valuer]);

  const exportCsv = () => downloadCsv(`diamond-stock-${todayInput()}.csv`, [['Shape', 'Size', 'Colour', 'In pcs', 'Out pcs', 'Net pcs', 'In ct', 'Out ct', 'Net ct', 'Value (gauge rate)'],
    ...sorted.map(g => { const v = valuer.value(g); return [g.shape, g.size, g.colour, g.inPcs, g.outPcs, g.netPcs, ct(g.inCt), ct(g.outCt), ct(g.netCt), v ? Math.round(v.amount) : '']; }),
    ['Total', '', '', t.inPcs, t.outPcs, t.netPcs, ct(t.inCt), ct(t.outCt), ct(t.netCt), Math.round(worth.amount)]]);

  const money = (g: StockGroup) => { const v = valuer.value(g); return v ? <span title={`${inr(v.rate)} a carat${v.exact ? '' : ' (rate of the nearest gauge size)'}`}>{v.exact ? '' : '~'}{inr(v.amount)}</span> : <span className="text-ink-3" title="No rate in the gauge">—</span>; };
  const th = (k: SortKey, label: string, right = true) => {
    const on = sortKey === k;
    return (
      <TableHead className={cn(TH, right && R)} aria-sort={on ? (desc ? 'descending' : 'ascending') : undefined}>
        <Button variant="ghost" size="xs" onClick={() => set({ ssort: on ? (desc ? (k === 'shape' ? null : k) : `-${k}`) : (k === 'shape' || k === 'size' ? k : `-${k}`) })} className={cn('h-6 gap-1 px-1.5 text-xs font-medium text-ink-3 hover:text-ink', right ? '-mr-1.5' : '-ml-1.5', on && 'text-ink')}>
          {label}{on && (desc ? <ArrowDown /> : <ArrowUp />)}
        </Button>
      </TableHead>
    );
  };
  const open = (g: StockGroup) => openStone(stoneId(g));
  const rowProps = (g: StockGroup) => ({ 'data-stock': stoneId(g), tabIndex: 0, title: 'Show this stone’s entries', onClick: () => open(g), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(g); } });

  return (
    <div className="flex flex-col gap-3">
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <Input className="min-w-full flex-1 sm:min-w-[200px] sm:max-w-xs" prefix={<Search />} value={text} placeholder="Search shape, size or colour…" aria-label="Search stock" onChange={e => { setText(e.target.value); set({ sq: e.target.value }); }} />
          <Select className="w-[calc(50%-4px)] sm:w-44" aria-label="Stock state" value={state} onChange={e => set({ sstate: e.target.value, zero: null })} options={STATES.slice(1).map(s => ({ value: s.value, label: s.label }))} placeholder="Any stock level" />
          <Segmented<View> value={view} onChange={v => set({ sview: v === 'table' ? 'table' : null })} 
            options={[{ value: 'group', label: 'By shape', icon: <LayoutGrid /> }, { value: 'table', label: 'Table', icon: <Rows3 /> }]} />
          <Button className="ml-auto" size="sm" icon={<Download className="h-3.5 w-3.5" />} disabled={!rows.length} onClick={exportCsv}>Export CSV</Button>
        </div>
        <div className="flex gap-1.5 overflow-x-auto border-t border-line px-3 py-2">
          <Chip active={!shape} onClick={() => set({ sshape: null })} count={matched.length}>All shapes</Chip>
          {shapes.map(([name]) => { const n = matched.filter(g => g.shape === name).length; return <Chip key={name} active={shape === name} onClick={() => set({ sshape: shape === name ? null : name })} count={n} className={cn(n === 0 && shape !== name && 'opacity-50')}>{name}</Chip>; })}
          {shape && !shapes.some(([name]) => name === shape) && <Chip active onClick={() => set({ sshape: null })} count={0}>{shape}</Chip>}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-b-lg border-t border-line bg-sunken/40 px-4 py-2 text-xs text-ink-2" data-testid="stock-totals">
          <span><span className="num font-semibold text-ink">{fmtNum(rows.length)}</span> {rows.length === 1 ? 'size' : 'sizes'}{rows.length !== stockList.length && <span className="text-ink-3"> of {fmtNum(stockList.length)}</span>}</span>
          <span>In stock <span className={cn('num font-semibold', t.netPcs < 0 ? 'text-danger' : 'text-ink')}>{fmtNum(t.netPcs)}</span> pcs <span className="num text-ink-3">· {ct(t.netCt)} ct</span></span>
          <span>Value <span className="num font-semibold text-ink">{valuer.ready ? inr(worth.amount) : '—'}</span>{worth.unpriced > 0 && <span className="text-ink-3"> · {plural(worth.unpriced, 'size')} without a gauge rate</span>}</span>
          {flagged > 0 && <span className="text-warn">{plural(flagged, 'size')} low, empty or below zero</span>}
        </div>
      </Card>

      {rows.length === 0 ? (
        <Card pad={false}><EmptyState icon={<Search />} title={stockList.length ? 'No stone matches' : 'No stock yet'} description={stockList.length ? 'Try a different search, shape or stock level.' : 'Stock is worked out from the ledger entries.'}
          action={stockList.length ? <Button onClick={() => { setText(''); set({ sq: null, sshape: null, sstate: null, zero: null }); }}>Show everything</Button> : undefined} /></Card>
      ) : view === 'group' ? (
        <div className={cn('gap-4', groups.length > 1 && 'xl:columns-2')}>
          {groups.map(gr => {
            const tot = sum(gr.list), v = valuer.total(gr.list), multi = gr.colours.length > 1;
            return (
              <Card pad={false} key={gr.name} data-shape={gr.name} className="mb-4 break-inside-avoid overflow-hidden">
                <div className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4">
                  <h2 className="flex items-baseline gap-2 text-sm font-semibold text-ink">{gr.name}<span className="num text-xs font-normal text-ink-3">{plural(gr.sizes.length, 'size')}{!multi && gr.colours[0] !== 'WHITE' ? ` · ${gr.colours[0]}` : ''}</span></h2>
                  <p className="num text-right text-xs text-ink-3"><span className={cn('text-sm font-medium', tot.netPcs < 0 ? 'text-danger' : 'text-ink')}>{fmtNum(tot.netPcs)}</span> pcs · {ct(tot.netCt)} ct{v.amount > 0 && <span className="hidden sm:inline"> · {inr(v.amount)}</span>}</p>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className={cn(GH, 'pl-4')}>Size</TableHead>
                      {multi ? gr.colours.map(c => <TableHead key={c} className={cn(GH, 'w-[72px] text-right')}>{c.charAt(0) + c.slice(1).toLowerCase()}</TableHead>) : <TableHead className={cn(GH, 'text-right')}>Pieces</TableHead>}
                      <TableHead className={cn(GH, 'w-[18%] min-w-[64px]')} aria-label="Left of what was received" />
                      <TableHead className={cn(GH, 'text-right')}>Carats</TableHead><TableHead className={cn(GH, 'pr-4 text-right')}>Value</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {gr.sizes.map(({ size, cells }) => {
                      const list = [...cells.values()], all = sum(list), one = list.length === 1 ? list[0] : null, st = stockState(all);
                      const value = list.reduce((n, g) => n + (valuer.value(g)?.amount ?? 0), 0), priced = list.some(g => valuer.value(g));
                      return (
                        <TableRow key={size} {...(one ? { ...rowProps(one), 'data-stock': multi ? undefined : stoneId(one) } : {})} className={cn(one ? 'cursor-pointer hover:bg-sunken/60 focus-visible:bg-sunken/60 focus-visible:outline-hidden' : 'hover:bg-transparent')}>
                          <TableCell className={cn(GD, 'pl-4')}><span className="flex items-center gap-2"><span className="code num font-medium text-ink">{size || '—'}</span>{!multi && <Flag state={st} />}</span></TableCell>
                          {multi ? gr.colours.map(c => { const g = cells.get(c); return (
                            <TableCell key={c} className={cn(GD, 'num text-right')}>{g
                              ? <Button variant="ghost" size="xs" data-stock={stoneId(g)} onClick={e => { e.stopPropagation(); open(g); }} title={`${STATE_LABEL[stockState(g)]}. Show entries`} className={cn('-mr-1 h-6 px-1 text-sm font-medium text-ink', pcsTone(stockState(g)), stockState(g) === 'low' && 'text-warn')}>{fmtNum(g.netPcs)}</Button>
                              : <span className="text-ink-3/60">·</span>}</TableCell>
                          ); }) : <TableCell className={cn(GD, 'num text-right font-medium', pcsTone(st))}>{fmtNum(all.netPcs)}</TableCell>}
                          <TableCell className={GD}><LeftBar g={all} /></TableCell>
                          <TableCell className={cn(GD, 'num text-right text-ink-2')}>{ct(all.netCt)}</TableCell>
                          <TableCell className={cn(GD, 'num pr-4 text-right text-ink-2')}>{one ? money(one) : priced ? inr(value) : <span className="text-ink-3">—</span>}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card pad={false} className="overflow-hidden">
          <Table className="min-w-[860px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {th('shape', 'Shape', false)}{th('size', 'Size', false)}<TableHead className={TH}>Colour</TableHead>{th('in', 'Received')}{th('out', 'Issued')}{th('net', 'In stock')}<TableHead className={cn(TH, 'w-24')} />{th('ct', 'Carats')}{th('value', 'Value')}<TableHead className={TH}>State</TableHead><TableHead className={cn(TH, 'w-px')} />
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map(g => {
                const st = stockState(g);
                return (
                  <TableRow key={stoneId(g)} {...rowProps(g)} className="group cursor-pointer focus-visible:bg-muted/50 focus-visible:outline-hidden">
                    <TableCell className={cn(TD, 'font-medium')}>{g.shape}</TableCell>
                    <TableCell className={cn(TD, 'code num')}>{g.size || '—'}</TableCell>
                    <TableCell className={cn(TD, 'text-ink-3')}>{g.colour}</TableCell>
                    <TableCell className={cn(TD, R, 'text-ink-2')}>{fmtNum(g.inPcs)}</TableCell>
                    <TableCell className={cn(TD, R, 'text-ink-2')}>{fmtNum(g.outPcs)}</TableCell>
                    <TableCell className={cn(TD, R, 'font-semibold', pcsTone(st))}>{fmtNum(g.netPcs)}</TableCell>
                    <TableCell className={TD}><LeftBar g={g} /></TableCell>
                    <TableCell className={cn(TD, R, g.netCt < 0 ? 'text-danger' : 'text-ink-2')}>{ct(g.netCt)}</TableCell>
                    <TableCell className={cn(TD, R, 'text-ink-2')}>{money(g)}</TableCell>
                    <TableCell className={TD}>{st === 'ok' ? <span className="text-xs text-ink-3">In stock</span> : <Flag state={st} />}</TableCell>
                    <TableCell className={cn(TD, 'py-0')} onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
                      <span className="opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100"><Button size="xs" variant="ghost" icon={<PencilLine />} onClick={() => setTarget(g)}>Correct</Button></span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter className="border-line-strong bg-sunken/50 font-semibold">
              <TableRow className="hover:bg-transparent">
                <TableCell className={TD} colSpan={3}>Total</TableCell>
                <TableCell className={cn(TD, R)}>{fmtNum(t.inPcs)}</TableCell><TableCell className={cn(TD, R)}>{fmtNum(t.outPcs)}</TableCell><TableCell className={cn(TD, R, t.netPcs < 0 && 'text-danger')}>{fmtNum(t.netPcs)}</TableCell><TableCell className={TD} />
                <TableCell className={cn(TD, R)}>{ct(t.netCt)}</TableCell><TableCell className={cn(TD, R)}>{valuer.ready ? inr(worth.amount) : '—'}</TableCell><TableCell className={TD} colSpan={2} />
              </TableRow>
            </TableFooter>
          </Table>
        </Card>
      )}
      {target && <CorrectionModal group={target} onClose={() => setTarget(null)} />}
    </div>
  );
}
