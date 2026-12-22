'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Plus, Search, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtINR, fmtNum, type GaugeHit } from '@/lib/domain';
import { Badge, Button, Card, IconButton, Input, Kbd } from '@/components/kit';
import { fmtCarat, fmtMoney, fmtPcsPerCt, stonePrice, type StockSum } from './lib';

export interface Asked { shape: string; size: string; known: boolean }

function Cell({ label, sub, children, className }: { label: string; sub?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('-mb-px -mr-px flex min-w-0 flex-col justify-center border-b border-r border-line px-4 py-2.5', className)}>
      <p className="truncate text-xs font-medium text-ink-3">{label}</p>
      <p className="num whitespace-nowrap text-[22px] font-semibold leading-8 tracking-tight text-ink">{children}</p>
      <p className="num min-h-4 text-xs text-ink-3">{sub}</p>
    </div>
  );
}

/**
 * The lookup bar. Type a shape and a size and the answer is shown large: weight of one stone, stones per carat,
 * rate, price of one stone and what is in stock. Typing a number anywhere on the screen starts a lookup.
 * While the box is empty the panel shows `idle` (the gauge at a glance).
 */
export function QuickLookup({ text, onText, asked, hit, inStock, idle, onShow, onAdd }: {
  text: string; onText: (v: string) => void; asked: Asked | null; hit: GaugeHit | null; inStock?: StockSum; idle: React.ReactNode;
  onShow: (shape: string, size: string) => void; onAdd: (shape: string, size: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pcsText, setPcsText] = useState('');
  const typed = text.trim() !== '';

  // A digit typed anywhere outside a field starts a lookup, so the answer is one keystroke away.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || !/^[0-9.]$/.test(e.key)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.closest('[data-gcell]'))) return;
      if (document.querySelector('[role="dialog"]')) return;
      const el = input.current; if (!el) return;
      el.focus(); el.select(); // the keystroke then replaces whatever was there
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pcs = Number(pcsText);
  const many = pcsText.trim() !== '' && Number.isFinite(pcs) && pcs > 0 ? pcs : null;
  const price = hit ? stonePrice(hit.caratPerStone, hit.avgRatePerCt) : null;
  const stockPcs = inStock?.pcs ?? 0;
  const worth = price != null && stockPcs > 0 ? price * stockPcs : null;

  return (
    <Card pad={false} className="flex min-w-0 flex-col overflow-hidden">
      <label className="flex h-11 shrink-0 cursor-text items-center gap-2.5 border-b border-line px-4">
        <Search className="h-4 w-4 shrink-0 text-ink-3" />
        <Input ref={input} id="gauge-lookup" value={text} onChange={e => onText(e.target.value)} autoComplete="off" spellCheck={false} aria-label="Look up a size"
          placeholder="Look up a size: pear 5x3, or 1.2 for round"
          onKeyDown={e => { if (e.key === 'Enter' && asked && hit) onShow(asked.shape, hit.matchedSizeStr); else if (e.key === 'Escape' && text) { e.preventDefault(); onText(''); setPcsText(''); } }}
          className="h-full flex-1 rounded-none border-0 bg-transparent px-0 text-base focus-visible:ring-0 md:text-base dark:bg-transparent" />
        {typed
          ? <IconButton label="Clear the lookup" size="xs" onClick={() => { onText(''); setPcsText(''); input.current?.focus(); }}><X className="size-3.5" /></IconButton>
          : <span className="hidden shrink-0 items-center gap-1.5 text-xs text-ink-3 lg:flex">Type a number anywhere <Kbd>0–9</Kbd></span>}
      </label>

      <div className="flex min-h-[104px] flex-1 flex-col">
        {!typed ? idle
          : !asked ? <p className="px-4 py-4 text-sm text-ink-3">Add a size, for example <span className="num text-ink-2">oval 4x3</span>. A number on its own is a round diameter; fancy sizes need a shape.</p>
          : !hit ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-4">
              <p className="text-sm text-ink-2">Nothing in the gauge for <span className="font-semibold text-ink">{asked.shape}</span> yet.</p>
              <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => onAdd(asked.shape, asked.size)}>Add {asked.shape} {asked.size}</Button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-2">
                <span className="num whitespace-nowrap text-md font-semibold text-ink">{asked.shape} {asked.size}</span>
                {hit.isExact ? <Badge tone="ok" dot>In the gauge</Badge> : <Badge tone="warn" dot>Not in the gauge · nearest is {hit.matchedSizeStr}</Badge>}
                <div className="ml-auto flex flex-wrap items-center justify-end gap-x-1.5 gap-y-1">
                  <label className="flex items-center gap-1.5 text-xs text-ink-3">
                    For
                    <Input size="sm" value={pcsText} onChange={e => setPcsText(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" placeholder="10" aria-label="Number of stones" className="num w-14 text-right" />
                    stones
                    {many && <span className="num whitespace-nowrap text-sm font-medium text-ink">= {fmtCarat(many * hit.caratPerStone)} ct{price != null && ` · ${fmtINR(many * price)}`}</span>}
                  </label>
                  {!hit.isExact && <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => onAdd(asked.shape, asked.size)}>Add this size</Button>}
                  <Button size="sm" variant="ghost" iconRight={<ArrowRight className="h-3.5 w-3.5" />} onClick={() => onShow(asked.shape, hit.matchedSizeStr)}><span className="hidden sm:inline">Show {hit.isExact ? '' : 'nearest '}in table</span><span className="sm:hidden">Show</span></Button>
                </div>
              </div>
              <div className="grid flex-1 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
                <Cell label="Carat per stone" sub={hit.isExact ? 'weight of one stone' : `from ${hit.matchedSizeStr}`}>
                  {fmtCarat(hit.caratPerStone)}<span className="ml-1 text-sm font-medium text-ink-3">ct</span>
                </Cell>
                <Cell label="Stones per carat" sub="pieces in one carat">{fmtPcsPerCt(hit.caratPerStone)}</Cell>
                <Cell label="Rate per carat" sub={hit.avgRatePerCt == null ? 'no rate entered yet' : 'average rate'}>{hit.avgRatePerCt == null ? <span className="font-normal text-ink-3">—</span> : fmtMoney(hit.avgRatePerCt)}</Cell>
                <Cell label="Price per stone" sub={price == null ? 'needs a rate' : 'carat × rate'}>
                  {price == null ? <span className="font-normal text-ink-3">—</span> : fmtMoney(price)}
                </Cell>
                <Cell label={`In stock, ${asked.size}`} className="col-span-2 sm:col-span-1"
                  sub={stockPcs === 0 ? 'none in the ledger' : <>{inStock!.colours.map(c => `${c.colour.toLowerCase()} ${fmtNum(c.pcs)}`).join(' · ')}{worth != null && ` · worth ${fmtINR(worth)}`}</>}>
                  {stockPcs === 0 ? <span className="font-normal text-ink-3">0</span> : <span className={stockPcs < 0 ? 'text-danger' : 'text-ok'}>{fmtNum(stockPcs)}<span className="ml-1 text-sm font-medium text-ink-3">pcs</span></span>}
                </Cell>
              </div>
            </>
          )}
      </div>
    </Card>
  );
}

/** One figure in the at-a-glance strip shown while the lookup box is empty. */
export function Glance({ label, value, sub, tone, active, onClick }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'warn'; active?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <span className="block max-w-full truncate text-xs font-medium text-muted-foreground">{label}</span>
      <span className={cn('num block text-[26px] leading-9 font-semibold tracking-tight whitespace-nowrap', tone === 'warn' ? 'text-warn' : 'text-foreground')}>{value}</span>
      <span className="block max-w-full truncate text-xs font-normal text-muted-foreground">{sub}</span>
    </>
  );
  const cell = '-mr-px -mb-px flex min-w-0 flex-col items-start justify-center gap-0 border-r border-b px-4 py-3 text-left';
  if (!onClick) return <div className={cell}>{body}</div>;
  return <Button variant="ghost" onClick={onClick} aria-pressed={!!active} className={cn(cell, 'h-auto rounded-none border-t-0 border-l-0 border-border', active && 'bg-muted')}>{body}</Button>;
}
