'use client';
import { useMemo, useState } from 'react';
import { ArrowRight, Plus, Search } from 'lucide-react';
import { fmtNum, lookupGaugeBySize, type GaugeEntry } from '@/lib/domain';
import { Badge, Button, Card, Input } from '@/components/ui';
import { entryKey, fmtCarat, fmtMoney, fmtPcsPerCt, parseLookup, stonePrice, type StockSum } from './lib';

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0"><p className="eyebrow">{label}</p><p className="num mt-0.5 whitespace-nowrap text-md font-semibold text-ink">{children}</p></div>;
}

/** Type a shape and a size, see the weight straight away: the exact gauge entry, or the nearest one. */
export function QuickLookup({ entries, shapes, stock, onShow, onAdd }:
  { entries: GaugeEntry[]; shapes: string[]; stock: Map<string, StockSum>; onShow: (shape: string, size: string) => void; onAdd: (shape: string, size: string) => void }) {
  const [text, setText] = useState('');
  const asked = useMemo(() => parseLookup(text, shapes), [text, shapes]);
  const hit = useMemo(() => (asked ? lookupGaugeBySize(entries, asked.shape, asked.size) : null), [asked, entries]);
  const inStock = asked ? stock.get(entryKey(asked.shape, asked.size)) : undefined;
  const typed = text.trim() !== '';

  return (
    <Card className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-5">
      <div className="lg:w-72 lg:shrink-0">
        <label htmlFor="gauge-lookup" className="label">Quick lookup</label>
        <Input id="gauge-lookup" prefix={<Search />} value={text} onChange={e => setText(e.target.value)} placeholder="pear 5x3, or 1.2 for round" autoComplete="off" spellCheck={false}
          onKeyDown={e => { if (e.key === 'Enter' && asked && hit) onShow(asked.shape, hit.matchedSizeStr); if (e.key === 'Escape') setText(''); }} />
      </div>
      <div className="min-h-[44px] min-w-0 flex-1 lg:border-l lg:border-line lg:pl-5">
        {!typed ? <p className="pt-1 text-sm text-ink-3 lg:pt-3">Type a shape and a size to see the carat weight per stone. A number on its own is a round diameter.</p>
          : !asked ? <p className="pt-1 text-sm text-ink-3 lg:pt-3">Add a size, for example <span className="num text-ink-2">oval 4x3</span>. Fancy sizes need a shape.</p>
          : !hit ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 lg:pt-1.5">
              <p className="text-sm text-ink-2">Nothing in the gauge for <span className="font-semibold text-ink">{asked.shape}</span> yet.</p>
              <Button size="sm" variant="soft" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => onAdd(asked.shape, asked.size)}>Add {asked.shape} {asked.size}</Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className="num whitespace-nowrap text-md font-semibold text-ink">{asked.shape} {asked.size}</span>
                {hit.isExact ? <Badge tone="ok" dot>In the gauge</Badge> : <Badge tone="warn" dot>Not in the gauge · nearest is {hit.matchedSizeStr}</Badge>}
                <div className="flex gap-1.5 sm:ml-auto">
                  {!hit.isExact && <Button size="sm" variant="soft" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => onAdd(asked.shape, asked.size)}>Add this size</Button>}
                  <Button size="sm" variant="ghost" iconRight={<ArrowRight className="h-3.5 w-3.5" />} onClick={() => onShow(asked.shape, hit.matchedSizeStr)}>Show {hit.isExact ? '' : 'nearest '}in table</Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-x-8 gap-y-2 sm:flex sm:flex-wrap">
                <Fact label={hit.isExact ? 'Carat / stone' : 'Carat / stone (nearest)'}>{fmtCarat(hit.caratPerStone)} ct</Fact>
                <Fact label="Stones / ct">{fmtPcsPerCt(hit.caratPerStone)}</Fact>
                <Fact label="Rate / ct">{fmtMoney(hit.avgRatePerCt)}</Fact>
                <Fact label="Price / stone">{fmtMoney(stonePrice(hit.caratPerStone, hit.avgRatePerCt))}</Fact>
                <Fact label={`In stock, ${asked.size}`}>{inStock && inStock.pcs !== 0 ? <span className={inStock.pcs < 0 ? 'text-danger' : undefined}>{fmtNum(inStock.pcs)} pcs</span> : <span className="font-normal text-ink-3">None</span>}</Fact>
              </div>
            </div>
          )}
      </div>
    </Card>
  );
}
