'use client';
import { useCallback } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { useLedger } from '@/lib/client';
import type { StockGroup } from '@/lib/domain';
import { Button, ErrorNote, IconButton, Page, Skeleton, Tabs } from '@/components/ui';
import { Entries } from './Entries';
import { NewEntry } from './NewEntry';
import { Overview } from './Overview';
import { Settings } from './Settings';
import { Stock } from './Stock';
import { useQuery } from './url';

type Tab = 'overview' | 'new' | 'entries' | 'stock' | 'settings';
const TABS: Tab[] = ['overview', 'new', 'entries', 'stock', 'settings'];
const ENTRY_FILTERS = { type: null, shape: null, size: null, colour: null, ref: null, from: null, to: null, q: null };

export default function LedgerView() {
  const q = useQuery();
  const { data, stock, stockList, error, isLoading, isValidating, mutate } = useLedger();
  const raw = q.get('tab') as Tab;
  const tab: Tab = TABS.includes(raw) ? raw : 'overview';
  const { set } = q;
  const go = useCallback((patch: Record<string, string | null>) => set({ ...(patch.tab === 'entries' ? ENTRY_FILTERS : {}), ...patch, tab: patch.tab === 'overview' ? null : patch.tab }, { push: true }), [set]);
  const openEntries = useCallback((g: StockGroup) => go({ tab: 'entries', shape: g.shape, size: g.size, colour: g.colour }), [go]);

  return (
    <Page title="Diamond ledger" subtitle="Stones received and issued, and what is in stock"
      actions={<>
        <IconButton label="Refresh" size="md" loading={isValidating && !!data} onClick={() => void mutate()}><RefreshCw className="h-4 w-4" /></IconButton>
        {tab !== 'new' && <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => go({ tab: 'new' })}>New entry</Button>}
      </>}
      tabs={<Tabs<Tab> value={tab} onChange={t => go({ tab: t })} tabs={[
        { value: 'overview', label: 'Overview' }, { value: 'new', label: 'New entry' }, { value: 'entries', label: 'Entries', count: data?.entries.length },
        { value: 'stock', label: 'Current stock', count: data ? stockList.length : undefined }, { value: 'settings', label: 'Settings' }]} />}>
      {error && !data ? <ErrorNote onRetry={() => void mutate()}>The ledger could not be loaded. {error instanceof Error ? error.message : ''}</ErrorNote>
        : !data ? (isLoading ? <div className="space-y-3"><Skeleton className="h-[104px] rounded-lg" /><Skeleton className="h-72 rounded-lg" /></div> : null)
        : tab === 'overview' ? <Overview entries={data.entries} stockList={stockList} go={go} />
        : tab === 'new' ? <NewEntry ledger={data} stock={stock} stockList={stockList} />
        : tab === 'entries' ? <Entries key={`${q.get('shape')}|${q.get('size')}|${q.get('colour')}`} entries={data.entries} get={q.get} set={set} />
        : tab === 'stock' ? <Stock stockList={stockList} get={q.get} set={set} openEntries={openEntries} />
        : <Settings ledger={data} />}
    </Page>
  );
}
