'use client';
import { useMemo } from 'react';
import { AlertCircle, ArrowDownLeft, ArrowUpRight, Gem, ListOrdered, Scale } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtDate, fmtNum, plural, type LedgerEntry, type StockGroup } from '@/lib/domain';
import { Button, Card, EmptyState, SectionTitle, Stat } from '@/components/ui';
import { EntriesTable, byNewest, ct, totalsOf } from './shared';

export function Overview({ entries, stockList, go }: { entries: LedgerEntry[]; stockList: StockGroup[]; go: (patch: Record<string, string | null>) => void }) {
  const t = useMemo(() => totalsOf(entries), [entries]);
  const last = useMemo(() => entries.reduce<string | null>((d, e) => (!d || e.date > d ? e.date : d), null), [entries]);
  const recent = useMemo(() => [...entries].sort(byNewest).slice(0, 10), [entries]);
  const negative = stockList.filter(g => g.netPcs < 0).length;
  const shapes = useMemo(() => {
    const map = new Map<string, { shape: string; pcs: number; ct: number; sizes: number }>();
    for (const g of stockList) {
      const s = map.get(g.shape) ?? { shape: g.shape, pcs: 0, ct: 0, sizes: 0 };
      s.pcs += g.netPcs; s.ct += g.netCt; if (g.netPcs > 0) s.sizes++;
      map.set(g.shape, s);
    }
    return [...map.values()].sort((a, b) => b.pcs - a.pcs);
  }, [stockList]);
  const max = Math.max(1, ...shapes.map(s => s.pcs));

  if (entries.length === 0) {
    return <Card pad={false}><EmptyState icon={<Gem />} title="The ledger is empty" description="Record the first parcel of stones to start tracking stock." action={<Button variant="primary" onClick={() => go({ tab: 'new' })}>New entry</Button>} /></Card>;
  }
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Net stock" value={<>{fmtNum(t.netPcs)} <span className="text-sm font-normal text-ink-3">pcs</span></>} sub={`${plural(stockList.filter(g => g.netPcs > 0).length, 'size')} in stock`} icon={<Gem />} tone="brand" onClick={() => go({ tab: 'stock' })} />
        <Stat label="Net weight" value={<>{ct(t.netCt)} <span className="text-sm font-normal text-ink-3">ct</span></>} sub="In minus out" icon={<Scale />} tone="gold" onClick={() => go({ tab: 'stock' })} />
        <Stat label="Total in" value={fmtNum(t.inPcs)} sub={`${ct(t.inCt)} ct received`} icon={<ArrowDownLeft />} tone="ok" onClick={() => go({ tab: 'entries', type: 'IN' })} />
        <Stat label="Total out" value={fmtNum(t.outPcs)} sub={`${ct(t.outCt)} ct issued`} icon={<ArrowUpRight />} tone="info" onClick={() => go({ tab: 'entries', type: 'OUT' })} />
        <Stat label="Entries" value={fmtNum(entries.length)} sub={last ? `Last on ${fmtDate(last)}` : 'No entries yet'} icon={<ListOrdered />} onClick={() => go({ tab: 'entries' })} className="col-span-2 lg:col-span-1" />
      </div>
      {negative > 0 && (
        <button type="button" onClick={() => go({ tab: 'stock' })} className="mt-3 flex w-full items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-left text-sm text-danger">
          <AlertCircle className="h-4 w-4 shrink-0" />{plural(negative, 'size')} below zero in the ledger. Open Current stock to correct {negative === 1 ? 'it' : 'them'}.
        </button>
      )}
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.9fr_1fr]">
        <Card pad={false} className="min-w-0 overflow-hidden">
          <div className="px-4 pt-4"><SectionTitle action={<button type="button" onClick={() => go({ tab: 'entries' })} className="text-sm font-medium text-brand hover:underline">All entries</button>}>Recent transactions</SectionTitle></div>
          <EntriesTable entries={recent} notes={false} className="border-t border-line" />
        </Card>
        <Card>
          <SectionTitle>Stock by shape</SectionTitle>
          <div className="space-y-2.5">
            {shapes.map(s => (
              <button key={s.shape} type="button" onClick={() => go({ tab: 'stock', sshape: s.shape })} className="group block w-full text-left">
                <span className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium text-ink group-hover:text-brand">{s.shape}</span>
                  <span className={cn('num', s.pcs < 0 ? 'text-danger' : 'text-ink-2')}><span className="font-semibold text-ink">{fmtNum(s.pcs)}</span> pcs · {ct(s.ct)} ct</span>
                </span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-sunken"><span className="block h-full rounded-full bg-brand" style={{ width: `${Math.max(0, (s.pcs / max) * 100)}%` }} /></span>
              </button>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
