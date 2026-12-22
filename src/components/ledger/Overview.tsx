'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Check, Gem } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtDateShort, fmtNum, plural, toDateInput, type LedgerEntry, type StockGroup } from '@/lib/domain';
import { Button, Card, EmptyState, Segmented } from '@/components/kit';
import { MovementChart, SERIES, movement, type Unit } from './MovementChart';
import { Kpis, LeftBar, PanelHead, RefLink, STATE_LABEL, Stone, TypeMark, byNewest, colourOf, ct, headLink, inr, linkBtn, sign, signedPcs, sizeOf, stockState, stoneId, totalsOf, useOrderLinks, useValuer, type Patch } from './shared';

const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return toDateInput(d); };
/** A whole list row as one kit Button. */
const row = 'h-auto w-full justify-start gap-3 rounded-none border-0 px-4 py-2 text-left text-sm font-normal whitespace-normal text-ink hover:bg-sunken/60 dark:hover:bg-sunken/60';

export function Overview({ entries, stockList, go, openStone, onNew }: {
  entries: LedgerEntry[]; stockList: StockGroup[]; go: (patch: Patch) => void; openStone: (id: string) => void; onNew: () => void;
}) {
  const links = useOrderLinks();
  const valuer = useValuer();
  const [unit, setUnit] = useState<Unit>('pcs');

  const s = useMemo(() => {
    const inStock = stockList.filter(g => g.netPcs > 0);
    const pcs = stockList.reduce((n, g) => n + g.netPcs, 0), carats = stockList.reduce((n, g) => n + g.netCt, 0);
    const month = totalsOf(entries.filter(e => e.date >= daysAgo(30)));
    const flagged = stockList.map(g => ({ g, state: stockState(g) })).filter(x => x.state !== 'ok')
      .sort((a, b) => ['negative', 'zero', 'low'].indexOf(a.state) - ['negative', 'zero', 'low'].indexOf(b.state) || a.g.netPcs / Math.max(1, a.g.inPcs) - b.g.netPcs / Math.max(1, b.g.inPcs));
    const count = (st: string) => flagged.filter(x => x.state === st).length;
    // Stock by shape
    const map = new Map<string, { shape: string; pcs: number; ct: number; sizes: number; list: StockGroup[] }>();
    for (const g of stockList) {
      const x = map.get(g.shape) ?? { shape: g.shape, pcs: 0, ct: 0, sizes: 0, list: [] };
      x.pcs += g.netPcs; x.ct += g.netCt; x.list.push(g); if (g.netPcs > 0) x.sizes++;
      map.set(g.shape, x);
    }
    const shapes = [...map.values()].sort((a, b) => b.pcs - a.pcs);
    // Most issued: the last 90 days, or everything when nothing was issued recently
    const issuedIn = (from: string) => {
      const out = new Map<string, number>();
      for (const e of entries) { if (e.date < from) continue; const p = -signedPcs(e); if (p > 0) { const k = `${e.shape}|${sizeOf(e)}|${colourOf(e)}`; out.set(k, (out.get(k) ?? 0) + p); } }
      return [...out.entries()].sort((a, b) => b[1] - a[1]);
    };
    let issued = issuedIn(daysAgo(90)), issuedNote = 'last 90 days';
    if (!issued.length) { issued = issuedIn(''); issuedNote = 'all time'; }
    return { inStock, pcs, carats, month, flagged, neg: count('negative'), zero: count('zero'), low: count('low'), shapes, issued: issued.slice(0, 8), issuedNote, recent: [...entries].sort(byNewest).slice(0, 9) };
  }, [entries, stockList]);
  const move = useMemo(() => movement(entries), [entries]);
  const worth = useMemo(() => valuer.total(stockList), [valuer, stockList]);
  const byKey = useMemo(() => new Map(stockList.map(g => [stoneId(g), g])), [stockList]);

  if (entries.length === 0) {
    return <Card pad={false}><EmptyState icon={<Gem />} title="The ledger is empty" description="Record the first parcel of stones to start tracking stock." action={<Button variant="primary" onClick={onNew}>New entry</Button>} /></Card>;
  }
  const maxShape = Math.max(1, ...s.shapes.map(x => x.pcs)), maxIssued = Math.max(1, ...s.issued.map(x => x[1]));
  const attention = s.flagged.length;
  return (
    <div className="flex flex-col gap-4">
      <Kpis items={[
        { label: 'In stock', value: fmtNum(s.pcs), unit: 'pcs', sub: `${plural(s.inStock.length, 'size')} · ${plural(s.shapes.filter(x => x.pcs > 0).length, 'shape')}`, onClick: () => go({ tab: 'stock' }) },
        { label: 'Weight', value: ct(s.carats), unit: 'ct', sub: 'received minus issued', onClick: () => go({ tab: 'stock' }) },
        { label: 'Stock value', value: valuer.ready ? inr(worth.amount) : '—', sub: worth.unpriced ? `${plural(worth.unpriced, 'size')} without a gauge rate` : 'at gauge rates', onClick: () => go({ tab: 'stock', sview: 'table', ssort: '-value' }) },
        { label: 'Received, 30 days', value: fmtNum(s.month.inPcs), unit: 'pcs', sub: `${ct(s.month.inCt)} ct`, onClick: () => go({ tab: 'entries', type: 'IN', from: daysAgo(30) }) },
        { label: 'Issued, 30 days', value: fmtNum(s.month.outPcs), unit: 'pcs', sub: `${ct(s.month.outCt)} ct`, onClick: () => go({ tab: 'entries', type: 'OUT', from: daysAgo(30) }) },
        { label: 'Needs attention', value: fmtNum(attention), unit: attention === 1 ? 'size' : 'sizes', tone: s.neg ? 'danger' : attention ? 'warn' : undefined,
          sub: attention ? [s.neg && `${s.neg} below zero`, s.zero && `${s.zero} none left`, s.low && `${s.low} low`].filter(Boolean).join(' · ') : 'nothing low or below zero', onClick: () => go({ tab: 'stock', sstate: 'attn' }) },
      ]} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
        {/* When did stones come in and go out? */}
        <Card pad={false} className="flex min-w-0 flex-col" data-testid="movement">
          <PanelHead title="Received and issued" note={`per ${move.by}, corrections included`}>
            <span className="hidden items-center gap-3 text-xs text-ink-2 sm:flex">{SERIES.map(x => <span key={x.key} className="flex items-center gap-1.5"><span className="size-2 rounded-[2px]" style={{ background: x.color }} />{x.label}</span>)}</span>
            <Segmented<Unit> size="sm" value={unit} onChange={setUnit} options={[{ value: 'pcs', label: 'Pieces' }, { value: 'ct', label: 'Carats' }]} />
          </PanelHead>
          <div className="flex flex-1 flex-col px-3 pb-2 pt-3">
            <p className="mb-1 flex items-center gap-3 px-1 text-xs text-ink-2 sm:hidden">{SERIES.map(x => <span key={x.key} className="flex items-center gap-1.5"><span className="size-2 rounded-[2px]" style={{ background: x.color }} />{x.label}</span>)}</p>
            <div className="relative min-h-[240px] flex-1"><MovementChart buckets={move.buckets} unit={unit} /></div>
          </div>
        </Card>

        {/* Where is the stock? */}
        <Card pad={false} className="min-w-0" data-testid="by-shape">
          <PanelHead title="Stock by shape" note={plural(s.shapes.length, 'shape')}><Button variant="ghost" size="xs" className={headLink} onClick={() => go({ tab: 'stock' })} iconRight={<ArrowUpRight />}>Current stock</Button></PanelHead>
          <ul className="py-1">
            {s.shapes.map(x => {
              const v = valuer.total(x.list);
              return (
                <li key={x.shape}>
                  <Button variant="ghost" onClick={() => go({ tab: 'stock', sshape: x.shape })} className={cn(row, 'grid grid-cols-[92px_minmax(0,1fr)_auto] py-1.5')}>
                    <span className="truncate font-medium text-ink">{x.shape}</span>
                    <span className="flex h-1.5 overflow-hidden rounded-full bg-line"><span className="rounded-full bg-ink" style={{ width: `${Math.max(0, (x.pcs / maxShape) * 100)}%` }} /></span>
                    <span className="num w-[168px] text-right text-xs text-ink-3 2xl:w-auto"><span className={cn('text-sm font-medium', x.pcs < 0 ? 'text-danger' : 'text-ink')}>{fmtNum(x.pcs)}</span> pcs · {x.ct.toFixed(2)} ct{v.amount > 0 && <span className="hidden min-[1500px]:inline xl:max-[1499px]:hidden"> · {inr(v.amount)}</span>}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1.5fr)]">
        {/* What is running out? */}
        <Card pad={false} className="min-w-0" data-testid="attention">
          <PanelHead title="Low or below zero" note={attention ? plural(attention, 'size') : undefined}>{attention > 0 && <Button variant="ghost" size="xs" className={headLink} onClick={() => go({ tab: 'stock', sstate: 'attn' })} iconRight={<ArrowUpRight />}>All</Button>}</PanelHead>
          {attention === 0 ? <p className="flex items-center gap-2 px-4 py-4 text-sm text-ink-2"><Check className="h-4 w-4 text-ok" />Every size has more than 15% of its stock left.</p> : (
            <ul className="divide-y divide-line">
              {s.flagged.slice(0, 8).map(({ g, state }) => (
                <li key={stoneId(g)}>
                  <Button variant="ghost" className={row} onClick={() => openStone(stoneId(g))}>
                    <span className="min-w-0 flex-1"><Stone shape={g.shape} size={g.size} colour={g.colour} className="block truncate" /><LeftBar g={g} className="mt-1.5" /></span>
                    <span className="num shrink-0 text-right text-xs text-ink-3">{fmtNum(g.netPcs)} of {fmtNum(g.inPcs)}<span className={cn('block font-medium', state === 'negative' ? 'text-danger' : state === 'low' ? 'text-warn' : 'text-ink-2')}>{STATE_LABEL[state]}</span></span>
                  </Button>
                </li>
              ))}
              {attention > 8 && <li className="px-4 py-2 text-xs text-ink-3">and {attention - 8} more</li>}
            </ul>
          )}
          <p className="border-t border-line px-4 py-2 text-xs text-ink-3">Low means 15% or less of what was received is left. <Link href="/stock-check" className="font-medium text-ink-2 hover:text-ink">Check against open orders</Link></p>
        </Card>

        {/* What do we use most? */}
        <Card pad={false} className="min-w-0" data-testid="most-issued">
          <PanelHead title="Most issued" note={s.issuedNote} />
          {s.issued.length === 0 ? <p className="px-4 py-4 text-sm text-ink-3">Nothing has been issued yet.</p> : (
            <ul className="divide-y divide-line">
              {s.issued.map(([k, n]) => {
                const [shape, size, colour] = k.split('|'), g = byKey.get(k), state = g ? stockState(g) : 'zero';
                return (
                  <li key={k}>
                    <Button variant="ghost" className={row} onClick={() => openStone(k)}>
                      <span className="min-w-0 flex-1"><Stone shape={shape} size={size} colour={colour} className="block truncate" /><span className="mt-1.5 flex h-1 overflow-hidden rounded-full bg-line"><span className="rounded-full bg-ink" style={{ width: `${(n / maxIssued) * 100}%` }} /></span></span>
                      <span className="num shrink-0 text-right text-xs text-ink-3"><span className="text-sm font-medium text-ink">{fmtNum(n)}</span> issued<span className={cn('block', state === 'negative' ? 'font-medium text-danger' : state === 'low' ? 'font-medium text-warn' : '')}>{fmtNum(g?.netPcs ?? 0)} left</span></span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* What just happened? */}
        <Card pad={false} className="min-w-0 lg:col-span-2 xl:col-span-1" data-testid="recent">
          <PanelHead title="Recent entries" note={fmtNum(entries.length)}><Button variant="ghost" size="xs" className={headLink} onClick={() => go({ tab: 'entries' })} iconRight={<ArrowUpRight />}>All entries</Button></PanelHead>
          <ul className="divide-y divide-line">
            {s.recent.map(e => {
              const p = signedPcs(e), k = `${e.shape}|${sizeOf(e)}|${colourOf(e)}`;
              return (
                <li key={e.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="num w-12 shrink-0 text-xs text-ink-3">{fmtDateShort(e.date)}</span>
                  <span className="w-11 shrink-0"><TypeMark type={e.type} short /></span>
                  <Button variant="ghost" onClick={() => openStone(k)} className={cn(linkBtn, 'block flex-1 truncate')}><Stone shape={e.shape} size={sizeOf(e)} colour={colourOf(e)} /></Button>
                  <span className="num w-14 shrink-0 text-right font-medium">{sign(p, fmtNum(Math.abs(p)))}</span>
                  <span className="hidden w-20 shrink-0 text-right sm:block"><RefLink value={e.ref} links={links} className="text-xs" /></span>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </div>
  );
}
