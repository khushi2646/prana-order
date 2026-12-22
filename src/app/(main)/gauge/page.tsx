'use client';
import { Suspense, useCallback, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Download, Plus, Ruler, Search, X } from 'lucide-react';
import { api, keys, mutate, refresh, useGauge, useLedger } from '@/lib/client';
import { downloadCsv, parseSize, plural, todayInput, type GaugeEntry } from '@/lib/domain';
import { Button, Card, Chip, EmptyState, ErrorNote, Input, Menu, Page, Skeleton, Tabs, confirm, toast } from '@/components/ui';
import { AddGaugeDrawer, emptyDraft, lastDraft, type GaugeDraft } from '@/components/gauge/AddGaugeDrawer';
import { GaugeTable, type GaugePatch, type SortDir, type SortKey } from '@/components/gauge/GaugeTable';
import { QuickLookup } from '@/components/gauge/QuickLookup';
import { entryKey, entryLabel, keyOf, sizeOf, stockByStone, stonePrice, up } from '@/components/gauge/lib';

type Tab = 'round' | 'fancy';
const SORTS: SortKey[] = ['shape', 'size', 'carat', 'rate', 'price', 'stock'];
const area = (e: GaugeEntry) => (e.W != null ? e.L * e.W : e.L * e.L);
const bySize = (a: GaugeEntry, b: GaugeEntry) => a.L - b.L || (a.W ?? 0) - (b.W ?? 0);
const isProductKey = (k: unknown) => typeof k === 'string' && k.startsWith('/api/products');

function GaugeScreen() {
  const router = useRouter(), pathname = usePathname(), params = useSearchParams();
  const { data, error, isLoading, mutate: reload } = useGauge();
  const { stockList } = useLedger();
  const entries = useMemo(() => data ?? [], [data]);

  const tab: Tab = params.get('tab') === 'fancy' ? 'fancy' : 'round';
  // The search box keeps its own text so typing never waits for the URL; every change is mirrored into ?q=.
  const [q, setQText] = useState(params.get('q') ?? '');
  const shapeFilter = tab === 'fancy' ? up(params.get('shape')) : '';
  const sortParam = params.get('sort') as SortKey | null;
  const sort: SortKey = sortParam && SORTS.includes(sortParam) && (tab === 'fancy' || sortParam !== 'shape') ? sortParam : tab === 'fancy' ? 'shape' : 'size';
  const dir: SortDir = params.get('dir') === 'desc' ? 'desc' : 'asc';

  const setParams = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    const s = next.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  }, [params, pathname, router]);

  const setQ = (v: string) => { setQText(v); setParams({ q: v || null }); };
  const [draft, setDraft] = useState<GaugeDraft | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);

  const stock = useMemo(() => stockByStone(stockList), [stockList]);
  const round = useMemo(() => entries.filter(e => e.type === 'ROUND'), [entries]);
  const fancy = useMemo(() => entries.filter(e => e.type === 'FANCY'), [entries]);
  const shapeCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of fancy) m.set(up(e.shape), (m.get(up(e.shape)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [fancy]);
  const allShapes = useMemo(() => ['ROUND', ...shapeCounts.map(([s]) => s)], [shapeCounts]);

  const rows = useMemo(() => {
    const tokens = q.toUpperCase().split(/\s+/).filter(Boolean);
    const list = (tab === 'round' ? round : fancy).filter(e => {
      if (shapeFilter && up(e.shape) !== shapeFilter) return false;
      if (!tokens.length) return true;
      const size = sizeOf(e), hay = `${up(e.shape)} ${size}`;
      return tokens.every(t => hay.includes(t) || (parseSize(t).L != null && entryKey(e.shape, t) === keyOf(e)) || (parseSize(t).W == null && parseSize(t).L != null && size.startsWith(parseSize(t).L!.toFixed(2))));
    });
    const stockOf = (e: GaugeEntry) => stock.get(keyOf(e))?.pcs ?? 0;
    const cmp: Record<SortKey, (a: GaugeEntry, b: GaugeEntry) => number> = {
      shape: (a, b) => up(a.shape).localeCompare(up(b.shape)) || bySize(a, b),
      size: (a, b) => (tab === 'round' ? bySize(a, b) : area(a) - area(b) || bySize(a, b)),
      carat: (a, b) => a.caratPerStone - b.caratPerStone,
      rate: (a, b) => (a.avgRatePerCt ?? -1) - (b.avgRatePerCt ?? -1),
      price: (a, b) => (stonePrice(a.caratPerStone, a.avgRatePerCt) ?? -1) - (stonePrice(b.caratPerStone, b.avgRatePerCt) ?? -1),
      stock: (a, b) => stockOf(a) - stockOf(b),
    };
    const sorted = [...list].sort((a, b) => cmp[sort](a, b) || up(a.shape).localeCompare(up(b.shape)) || bySize(a, b));
    return dir === 'desc' ? sorted.reverse() : sorted;
  }, [tab, round, fancy, shapeFilter, q, sort, dir, stock]);

  const onSort = (k: SortKey) => setParams(sort === k ? { sort: k, dir: dir === 'asc' ? 'desc' : null } : { sort: k, dir: null });

  const flash = (id: string) => {
    setFlashId(id);
    setTimeout(() => document.getElementById(`gauge-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
    setTimeout(() => setFlashId(cur => (cur === id ? null : cur)), 2600);
  };
  /** Bring one entry into view: right tab, right shape, filters that could hide it cleared. */
  const showEntry = (e: GaugeEntry) => {
    setParams({ tab: e.type === 'FANCY' ? 'fancy' : null, shape: e.type === 'FANCY' ? up(e.shape) : null, q: null });
    setQText('');
    flash(e._id);
  };

  const save = useCallback(async (e: GaugeEntry, patch: GaugePatch) => {
    void mutate<GaugeEntry[]>(keys.gauge, list => list?.map(x => (x._id === e._id ? { ...x, ...patch } : x)), { revalidate: false });
    try {
      const res = await api<GaugeEntry & { weightChanged?: boolean }>(`/api/gauge/${e._id}`, { method: 'PATCH', body: patch });
      if (res.weightChanged) {
        toast.info(`Saved. Product weights that use ${entryLabel(e)} are being updated now.`);
        // The recalculation runs in the background on the server; pick up the new product totals once it has had a moment.
        setTimeout(() => void mutate(isProductKey), 2500);
      } else toast.success('caratPerStone' in patch ? 'Saved' : 'Rate saved');
    } catch (err) {
      void refresh(keys.gauge);
      toast.error(err);
    }
  }, []);

  const restore = useCallback(async (e: GaugeEntry) => {
    try {
      const created = await api<GaugeEntry>(keys.gauge, { method: 'POST', body: { type: e.type, shape: e.shape, L: e.L, W: e.W, caratPerStone: e.caratPerStone, avgRatePerCt: e.avgRatePerCt } });
      await mutate<GaugeEntry[]>(keys.gauge, list => [...(list ?? []), created], { revalidate: false });
      toast.success(`${entryLabel(e)} is back in the gauge`);
    } catch (err) { toast.error(err); }
  }, []);
  const remove = useCallback(async (e: GaugeEntry) => {
    const ok = await confirm({ title: `Delete ${entryLabel(e)}?`, message: 'It is taken out of the gauge. Product weights that were already worked out from it stay as they are.', danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    void mutate<GaugeEntry[]>(keys.gauge, list => list?.filter(x => x._id !== e._id), { revalidate: false });
    try {
      await api(`/api/gauge/${e._id}`, { method: 'DELETE' });
      toast.success(`${entryLabel(e)} deleted`, { label: 'Undo', onClick: () => void restore(e) });
    } catch (err) {
      void refresh(keys.gauge);
      toast.error(err);
    }
  }, [restore]);

  const exportCsv = (list: GaugeEntry[], name: string) => {
    downloadCsv(`${name}-${todayInput()}.csv`, [
      ['Type', 'Shape', 'Size', 'L (mm)', 'W (mm)', 'Carat per stone', 'Stones per carat', 'Avg rate per carat', 'Price per stone', 'In stock (pcs)'],
      ...list.map(e => {
        const price = stonePrice(e.caratPerStone, e.avgRatePerCt);
        return [e.type, up(e.shape), sizeOf(e), e.L, e.W, e.caratPerStone, e.caratPerStone > 0 ? +(1 / e.caratPerStone).toFixed(2) : '', e.avgRatePerCt, price != null ? +price.toFixed(2) : '', stock.get(keyOf(e))?.pcs ?? 0];
      }),
    ]);
  };

  const openAdd = (over?: Partial<GaugeDraft>) => setDraft(over ? emptyDraft(over) : tab === 'fancy' ? { ...lastDraft(), type: 'FANCY', shape: shapeFilter || lastDraft().shape } : emptyDraft());
  const addFromLookup = (shape: string, size: string) => {
    const { L, W } = parseSize(size);
    openAdd({ type: shape === 'ROUND' ? 'ROUND' : 'FANCY', shape: shape === 'ROUND' ? '' : shape, L: L != null ? String(L) : '', W: W != null ? String(W) : '' });
  };

  const firstLoad = isLoading && !data;
  const filtered = !!q || !!shapeFilter;

  return (
    <Page width="default" title="Diamond gauge"
      subtitle={data ? `${plural(entries.length, 'size')} · ${round.length} round · ${fancy.length} fancy` : 'Carat weight per stone, by shape and size'}
      actions={<>
        <Menu trigger={toggle => <Button icon={<Download className="h-4 w-4" />} onClick={toggle} disabled={!entries.length} aria-label="Export"><span className="hidden sm:inline">Export</span></Button>}
          items={[
            { label: `This view (${rows.length})`, onSelect: () => exportCsv(rows, `gauge-${shapeFilter ? shapeFilter.toLowerCase() : tab}`), disabled: !rows.length },
            { label: `Whole gauge (${entries.length})`, onSelect: () => exportCsv([...[...round].sort(bySize), ...[...fancy].sort((a, b) => up(a.shape).localeCompare(up(b.shape)) || bySize(a, b))], 'gauge') },
          ]} />
        <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => openAdd()}><span className="sm:hidden">Add</span><span className="hidden sm:inline">Add entry</span></Button>
      </>}
      tabs={<Tabs<Tab> value={tab} onChange={t => setParams({ tab: t === 'fancy' ? 'fancy' : null, shape: null, sort: null, dir: null })}
        tabs={[{ value: 'round', label: 'Round', count: data ? round.length : undefined }, { value: 'fancy', label: 'Fancy', count: data ? fancy.length : undefined }]} />}>

      {error && !data ? <ErrorNote onRetry={() => void reload()}>The gauge could not be loaded. {error instanceof Error ? error.message : ''}</ErrorNote> : (
        <div className="space-y-4">
          <QuickLookup entries={entries} shapes={allShapes} stock={stock} onAdd={addFromLookup}
            onShow={(shape, size) => { const e = entries.find(x => keyOf(x) === entryKey(shape, size)); if (e) showEntry(e); }} />

          <Card pad={false}>
            <div className="space-y-2.5 border-b border-line p-3">
              <div className="flex items-center gap-3">
                <Input className="min-w-0 flex-1 sm:w-64 sm:flex-none" size="sm" prefix={<Search />} value={q} onChange={e => setQ(e.target.value)}
                  placeholder={tab === 'round' ? 'Search a diameter, e.g. 1.2' : 'Search shape or size, e.g. 5x3'} aria-label="Search the gauge"
                  suffix={q ? <button type="button" aria-label="Clear search" onClick={() => setQ('')} className="flex text-ink-3 hover:text-ink"><X className="h-3.5 w-3.5" /></button> : undefined} />
                <p className="num ml-auto shrink-0 text-xs text-ink-3">{data ? (filtered ? `${rows.length} of ${tab === 'round' ? round.length : fancy.length}` : plural(rows.length, 'size')) : ''}</p>
              </div>
              {tab === 'fancy' && shapeCounts.length > 0 && (
                <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
                  <Chip active={!shapeFilter} count={fancy.length} onClick={() => setParams({ shape: null })}>All</Chip>
                  {shapeCounts.map(([s, n]) => <Chip key={s} active={shapeFilter === s} count={n} onClick={() => setParams({ shape: shapeFilter === s ? null : s })}>{s[0] + s.slice(1).toLowerCase()}</Chip>)}
                </div>
              )}
            </div>

            {firstLoad ? <div className="space-y-2 p-3">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-7" />)}</div>
              : rows.length === 0 ? (
                filtered
                  ? <EmptyState icon={<Search />} title="No sizes match" description="Try a different size, or clear the filters." action={<Button onClick={() => { setQText(''); setParams({ q: null, shape: null }); }}>Clear filters</Button>} />
                  : <EmptyState icon={<Ruler />} title={tab === 'round' ? 'No round sizes yet' : 'No fancy sizes yet'} description="Add the weight of one stone for each size you use. Product stone weights are worked out from it."
                      action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => openAdd()}>Add entry</Button>} />
              ) : <GaugeTable rows={rows} fancy={tab === 'fancy'} stock={stock} sort={sort} dir={dir} flashId={flashId} onSort={onSort} onSave={save} onDelete={remove} />}
          </Card>
          {rows.length > 0 && <p className="text-xs text-ink-3">Click a carat or rate to change it. Enter saves, Esc cancels. Changing a carat weight updates the stone weights of every product that uses that size.</p>}
        </div>
      )}

      {draft && <AddGaugeDrawer initial={draft} entries={entries} onClose={() => setDraft(null)} onCreated={e => { toast.success(`${entryLabel(e)} added`); showEntry(e); }} />}
    </Page>
  );
}

export default function GaugePage() {
  return <Suspense fallback={null}><GaugeScreen /></Suspense>;
}
