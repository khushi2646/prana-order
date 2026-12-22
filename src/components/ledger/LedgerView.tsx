'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { useLedger } from '@/lib/client';
import type { StockGroup } from '@/lib/domain';
import { Button, ErrorNote, IconButton, Kbd, Page, Skeleton, Tabs } from '@/components/kit';
import { Entries } from './Entries';
import type { EntryPreset } from './EntryForm';
import { EntryPanel, SessionEntries, type Session } from './NewEntry';
import { Overview } from './Overview';
import { Settings } from './Settings';
import { Stock } from './Stock';
import { StoneHistory } from './StoneHistory';
import type { Patch } from './shared';
import { useQuery } from './url';

type Tab = 'overview' | 'new' | 'entries' | 'stock' | 'settings';
const TABS: Tab[] = ['overview', 'new', 'entries', 'stock', 'settings'];
const ENTRY_FILTERS = { type: null, shape: null, size: null, colour: null, ref: null, from: null, to: null, q: null };
const STOCK_FILTERS = { sq: null, sshape: null, sstate: null, zero: null, ssort: null };

export default function LedgerView() {
  const q = useQuery();
  const { data, stock, stockList, error, isLoading, isValidating, mutate } = useLedger();
  const raw = q.get('tab') as Tab;
  const tab: Tab = TABS.includes(raw) ? raw : 'overview';
  const adding = q.get('add') === '1' && tab !== 'new';
  const stone = q.get('stone');
  const { set } = q;

  // Entries typed in during this visit (for Undo), shared by the form wherever it is open.
  const [ids, setIds] = useState<number[]>([]);
  const session = useMemo<Session>(() => ({ ids, add: id => setIds(l => [id, ...l]), drop: id => setIds(l => l.filter(x => x !== id)) }), [ids]);
  const [preset, setPreset] = useState<{ value?: EntryPreset; n: number }>({ n: 0 });

  /** Change tab (adds a Back step). Arriving on Entries or Current stock starts from clean filters plus whatever the link asks for. */
  const go = useCallback((patch: Patch) => set({ ...(patch.tab === 'entries' ? ENTRY_FILTERS : {}), ...(patch.tab === 'stock' ? STOCK_FILTERS : {}), stone: null, ...patch, tab: patch.tab === 'overview' ? null : patch.tab }, { push: true }), [set]);
  const openStone = useCallback((id: string) => set({ stone: id }, { push: true }), [set]);
  const openForm = useCallback(() => set({ add: '1' }), [set]);
  const closeForm = useCallback(() => set({ add: null }), [set]);
  const addFor = useCallback((p: EntryPreset) => { setPreset(v => ({ value: p, n: v.n + 1 })); set(tab === 'new' ? { stone: null } : { stone: null, add: '1' }); window.scrollTo({ top: 0 }); }, [set, tab]);
  const showEntries = useCallback((g: Pick<StockGroup, 'shape' | 'size' | 'colour'>) => go({ tab: 'entries', shape: g.shape, size: g.size, colour: g.colour }), [go]);

  // N opens the entry form from any tab (unless something is being typed or a dialog is open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (document.querySelector('[role=dialog]')) return;
      e.preventDefault();
      if (tab === 'new') document.querySelector<HTMLInputElement>('[data-testid=entry-form] input[role=combobox]')?.focus(); else openForm();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [tab, openForm]);

  return (
    <Page title="Diamond ledger" subtitle="Stones received and issued, and what is in stock"
      actions={<>
        <IconButton label="Refresh" size="md" loading={isValidating && !!data} onClick={() => void mutate()}><RefreshCw className="h-4 w-4" /></IconButton>
        {tab !== 'new' && (adding
          ? <Button onClick={closeForm}>Close entry form</Button>
          : <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openForm}>New entry<Kbd className="ml-1 hidden border-brand-on/25 bg-brand-on/10 text-brand-on/80 md:inline-flex">N</Kbd></Button>)}
      </>}
      tabs={<Tabs<Tab> value={tab} onChange={t => go({ tab: t })} tabs={[
        { value: 'overview', label: 'Overview' }, { value: 'new', label: 'New entry' }, { value: 'entries', label: 'Entries', count: data?.entries.length },
        { value: 'stock', label: 'Current stock', count: data ? stockList.length : undefined }, { value: 'settings', label: 'Settings' }]} />}>
      {error && !data ? <ErrorNote onRetry={() => void mutate()}>The ledger could not be loaded. {error instanceof Error ? error.message : ''}</ErrorNote>
        : !data ? (isLoading ? <div className="space-y-4"><Skeleton className="h-[84px] rounded-lg" /><Skeleton className="h-72 rounded-lg" /></div> : null)
        : (
          <>
            {(adding || tab === 'new') && (
              <div className="mb-4" onKeyDown={adding ? e => { if (e.key === 'Escape' && !e.defaultPrevented) closeForm(); } : undefined}>
                <EntryPanel key={preset.n} ledger={data} stock={stock} stockList={stockList} preset={preset.value} session={session} onClose={adding ? closeForm : undefined} />
              </div>
            )}
            {tab === 'overview' ? <Overview entries={data.entries} stockList={stockList} go={go} openStone={openStone} onNew={openForm} />
              : tab === 'new' ? <SessionEntries ledger={data} session={session} />
              : tab === 'entries' ? <Entries key={`${q.get('shape')}|${q.get('size')}|${q.get('colour')}`} entries={data.entries} get={q.get} set={set} openStone={openStone} />
              : tab === 'stock' ? <Stock stockList={stockList} get={q.get} set={set} openStone={openStone} />
              : <Settings ledger={data} />}
            {stone && <StoneHistory key={stone} id={stone} entries={data.entries} stock={stock} onClose={() => set({ stone: null })} onAdd={addFor} onShowEntries={showEntries} />}
          </>
        )}
    </Page>
  );
}
