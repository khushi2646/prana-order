'use client';
import { Suspense, useCallback, useMemo, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Download, Plus, Ruler, Search, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, keys, mutate, refresh, useGauge, useLedger } from '@/lib/client';
import { downloadCsv, fmtNum, lookupGaugeBySize, parseSize, plural, todayInput, type GaugeEntry } from '@/lib/domain';
import { Button, Card, Chip, EmptyState, ErrorNote, IconButton, Input, Menu, Page, Segmented, Skeleton, Tabs, confirm, toast } from '@/components/kit';
import { AddGaugeDrawer, emptyDraft, lastDraft, type GaugeDraft } from '@/components/gauge/AddGaugeDrawer';
import { GaugeCurve } from '@/components/gauge/GaugeCurve';
import { GaugeTable, type GaugePatch, type SortDir, type SortKey } from '@/components/gauge/GaugeTable';
import { Glance, QuickLookup } from '@/components/gauge/QuickLookup';
import { areaOf, bySize, entryKey, entryLabel, fmtMoneyShort, keyOf, missingFromGauge, oddRoundWeights, parseLookup, sizeOf, stockByStone, stockValue, stonePrice, titleCase, up } from '@/components/gauge/lib';

type Tab = 'round' | 'fancy';
type Only = 'all' | 'stock' | 'norate';
const SORTS: SortKey[] = ['shape', 'size', 'carat', 'rate', 'price', 'stock', 'value'];
const isProductKey = (k: unknown) => typeof k === 'string' && k.startsWith('/api/products');

function GaugeScreen() {
  const pathname = usePathname(), params = useSearchParams();
  const { data, error, isLoading, mutate: reload } = useGauge();
  const { stockList } = useLedger();
  const entries = useMemo(() => data ?? [], [data]);

  const tab: Tab = params.get('tab') === 'fancy' ? 'fancy' : 'round';
  // The search box keeps its own text so typing never waits for the URL; every change is mirrored into ?q=.
  const [q, setQText] = useState(params.get('q') ?? '');
  const shapeFilter = tab === 'fancy' ? up(params.get('shape')) : '';
  const only: Only = params.get('only') === 'stock' ? 'stock' : params.get('only') === 'norate' ? 'norate' : 'all';
  const sortParam = params.get('sort') as SortKey | null;
  const sort: SortKey = sortParam && SORTS.includes(sortParam) && (tab === 'fancy' || sortParam !== 'shape') ? sortParam : tab === 'fancy' ? 'shape' : 'size';
  const dir: SortDir = params.get('dir') === 'desc' ? 'desc' : 'asc';

  const setParams = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    const s = next.toString();
    window.history.replaceState(null, '', s ? `${pathname}?${s}` : pathname); // stays in sync with useSearchParams, no server round trip
  }, [params, pathname]);

  const setQ = (v: string) => { setQText(v); setParams({ q: v || null }); };
  const [draft, setDraft] = useState<GaugeDraft | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [lookup, setLookup] = useState('');
  const [allMissing, setAllMissing] = useState(false);

  const stock = useMemo(() => stockByStone(stockList), [stockList]);
  const round = useMemo(() => entries.filter(e => e.type === 'ROUND'), [entries]);
  const fancy = useMemo(() => entries.filter(e => e.type === 'FANCY'), [entries]);
  const shapeCounts = useMemo(() => {
    const m = new Map<string, { n: number; pcs: number }>();
    for (const e of fancy) { const s = up(e.shape), c = m.get(s) ?? { n: 0, pcs: 0 }; c.n++; c.pcs += Math.max(0, stock.get(keyOf(e))?.pcs ?? 0); m.set(s, c); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [fancy, stock]);
  const allShapes = useMemo(() => ['ROUND', ...shapeCounts.map(([s]) => s)], [shapeCounts]);
  const odd = useMemo(() => oddRoundWeights(entries), [entries]);
  const missingAll = useMemo(() => missingFromGauge(entries, stockList), [entries, stockList]);

  /** Everything on the current tab (and shape, when one is chosen), before search and the quick filter. */
  const scope = useMemo(() => (tab === 'round' ? round : shapeFilter ? fancy.filter(e => up(e.shape) === shapeFilter) : fancy), [tab, round, fancy, shapeFilter]);
  const missing = useMemo(() => missingAll.filter(m => (tab === 'round' ? m.shape === 'ROUND' : m.shape !== 'ROUND' && (!shapeFilter || m.shape === shapeFilter))), [missingAll, tab, shapeFilter]);

  const glance = useMemo(() => {
    let noRate = 0, pcs = 0, sizesInStock = 0, value = 0, unpriced = 0;
    for (const e of scope) {
      if (e.avgRatePerCt == null) noRate++;
      const s = stock.get(keyOf(e));
      if (s && s.pcs > 0) { pcs += s.pcs; sizesInStock++; const v = stockValue(e, s); if (v != null) value += v; else unpriced++; }
    }
    return { noRate, pcs, sizesInStock, value, unpriced };
  }, [scope, stock]);

  const rows = useMemo(() => {
    const tokens = q.toUpperCase().split(/\s+/).filter(Boolean);
    const stockOf = (e: GaugeEntry) => stock.get(keyOf(e))?.pcs ?? 0;
    const list = scope.filter(e => {
      if (only === 'stock' && stockOf(e) <= 0) return false;
      if (only === 'norate' && e.avgRatePerCt != null) return false;
      if (!tokens.length) return true;
      const size = sizeOf(e), hay = `${up(e.shape)} ${size}`;
      return tokens.every(t => hay.includes(t) || (parseSize(t).L != null && entryKey(e.shape, t) === keyOf(e)) || (parseSize(t).W == null && parseSize(t).L != null && size.startsWith(parseSize(t).L!.toFixed(2))));
    });
    const cmp: Record<SortKey, (a: GaugeEntry, b: GaugeEntry) => number> = {
      shape: (a, b) => up(a.shape).localeCompare(up(b.shape)) || bySize(a, b),
      size: (a, b) => (tab === 'round' ? bySize(a, b) : areaOf(a) - areaOf(b) || bySize(a, b)),
      carat: (a, b) => a.caratPerStone - b.caratPerStone,
      rate: (a, b) => (a.avgRatePerCt ?? -1) - (b.avgRatePerCt ?? -1),
      price: (a, b) => (stonePrice(a.caratPerStone, a.avgRatePerCt) ?? -1) - (stonePrice(b.caratPerStone, b.avgRatePerCt) ?? -1),
      stock: (a, b) => stockOf(a) - stockOf(b),
      value: (a, b) => (stockValue(a, stock.get(keyOf(a))) ?? -1) - (stockValue(b, stock.get(keyOf(b))) ?? -1),
    };
    const sorted = [...list].sort((a, b) => cmp[sort](a, b) || up(a.shape).localeCompare(up(b.shape)) || bySize(a, b));
    return dir === 'desc' ? sorted.reverse() : sorted;
  }, [tab, scope, only, q, sort, dir, stock]);

  const onSort = (k: SortKey) => setParams(sort === k ? { sort: k, dir: dir === 'asc' ? 'desc' : null } : { sort: k, dir: null });

  const flash = (id: string) => {
    setFlashId(id);
    setTimeout(() => document.getElementById(`gauge-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
    setTimeout(() => setFlashId(cur => (cur === id ? null : cur)), 2600);
  };
  /** Bring one entry into view: right tab, right shape, filters that could hide it cleared. */
  const showEntry = (e: GaugeEntry) => {
    setParams({ tab: e.type === 'FANCY' ? 'fancy' : null, shape: e.type === 'FANCY' ? up(e.shape) : null, q: null, only: null });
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
      ['Type', 'Shape', 'Size', 'L (mm)', 'W (mm)', 'Carat per stone', 'Stones per carat', 'Avg rate per carat', 'Price per stone', 'In stock (pcs)', 'Value in stock'],
      ...list.map(e => {
        const price = stonePrice(e.caratPerStone, e.avgRatePerCt), s = stock.get(keyOf(e)), value = stockValue(e, s);
        return [e.type, up(e.shape), sizeOf(e), e.L, e.W, e.caratPerStone, e.caratPerStone > 0 ? +(1 / e.caratPerStone).toFixed(2) : '', e.avgRatePerCt, price != null ? +price.toFixed(2) : '', s?.pcs ?? 0, value != null ? +value.toFixed(2) : ''];
      }),
    ]);
  };

  const openAdd = (over?: Partial<GaugeDraft>) => setDraft(over ? emptyDraft(over) : tab === 'fancy' ? { ...lastDraft(), type: 'FANCY', shape: shapeFilter || lastDraft().shape } : emptyDraft());
  const addFromLookup = (shape: string, size: string) => {
    const { L, W } = parseSize(size);
    openAdd({ type: shape === 'ROUND' ? 'ROUND' : 'FANCY', shape: shape === 'ROUND' ? '' : shape, L: L != null ? String(L) : '', W: W != null ? String(W) : '' });
  };

  // The lookup: what was asked, and the exact or nearest entry.
  const asked = useMemo(() => parseLookup(lookup, allShapes), [lookup, allShapes]);
  const hit = useMemo(() => (asked ? lookupGaugeBySize(entries, asked.shape, asked.size) : null), [asked, entries]);

  // The weight curve: round by diameter, or one fancy shape by face area.
  const curveShape = tab === 'round' ? 'ROUND' : shapeFilter;
  const curve = useMemo(() => {
    if (!curveShape) return null;
    const list = curveShape === 'ROUND' ? round : fancy.filter(e => up(e.shape) === curveShape);
    if (list.length < 4) return null;
    return list.map(e => ({ id: e._id, x: curveShape === 'ROUND' ? e.L : areaOf(e), y: e.caratPerStone, label: sizeOf(e), odd: odd.has(e._id) }));
  }, [curveShape, round, fancy, odd]);
  const mark = useMemo(() => {
    if (!asked || !hit || asked.shape !== curveShape) return null;
    const { L, W } = parseSize(asked.size);
    if (L == null) return null;
    return { x: curveShape === 'ROUND' ? L : L * (W ?? L), y: hit.caratPerStone, label: asked.size, exact: hit.isExact };
  }, [asked, hit, curveShape]);

  const firstLoad = isLoading && !data;
  const filtered = !!q || only !== 'all';
  const scopeName = tab === 'round' ? 'Round' : shapeFilter ? titleCase(shapeFilter) : 'Fancy';
  const range = tab === 'round' && round.length ? (() => { const s = [...round].sort(bySize); return `${sizeOf(s[0])} to ${sizeOf(s[s.length - 1])} mm`; })() : null;
  
  const idle = (
    <div className="grid flex-1 grid-cols-2 sm:grid-cols-4">
      <Glance label={`${scopeName} sizes`} value={data ? fmtNum(scope.length) : '—'} sub={range ?? (tab === 'fancy' && !shapeFilter ? plural(shapeCounts.length, 'shape') : 'in the gauge')} />
      <Glance label="Without a rate" value={data ? fmtNum(glance.noRate) : '—'} sub={only === 'norate' ? 'showing only these' : glance.noRate ? 'click to show only these' : 'every size is priced'} active={only === 'norate'}
        onClick={glance.noRate || only === 'norate' ? () => setParams({ only: only === 'norate' ? null : 'norate' }) : undefined} />
      <Glance label="In stock" value={<>{fmtNum(glance.pcs)}<span className="ml-1 text-sm font-medium text-ink-3">pcs</span></>} sub={only === 'stock' ? 'showing only these' : glance.sizesInStock ? `across ${plural(glance.sizesInStock, 'size')}` : 'nothing in the ledger'} active={only === 'stock'}
        onClick={glance.sizesInStock || only === 'stock' ? () => setParams({ only: only === 'stock' ? null : 'stock' }) : undefined} />
      <Glance label="Stock value" value={fmtMoneyShort(glance.value)} sub={glance.unpriced ? `${glance.unpriced} in stock ${glance.unpriced === 1 ? 'has' : 'have'} no rate` : 'pieces × price per stone'} />
    </div>
  );

  return (
    <Page title="Diamond gauge"
      subtitle={data ? `${plural(entries.length, 'size')} · ${round.length} round · ${fancy.length} fancy` : 'Carat weight per stone, by shape and size'}
      actions={<>
        <Menu trigger={toggle => <Button icon={<Download className="h-4 w-4" />} onClick={toggle} disabled={!entries.length} aria-label="Export"><span className="hidden sm:inline">Export</span></Button>}
          items={[
            { label: `This view (${rows.length})`, onSelect: () => exportCsv(rows, `gauge-${shapeFilter ? shapeFilter.toLowerCase().replace(/\s+/g, '-') : tab}`), disabled: !rows.length },
            { label: `Whole gauge (${entries.length})`, onSelect: () => exportCsv([...[...round].sort(bySize), ...[...fancy].sort((a, b) => up(a.shape).localeCompare(up(b.shape)) || bySize(a, b))], 'gauge') },
          ]} />
        <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => openAdd()}><span className="sm:hidden">Add</span><span className="hidden sm:inline">Add entry</span></Button>
      </>}
      tabs={<Tabs<Tab> value={tab} onChange={t => setParams({ tab: t === 'fancy' ? 'fancy' : null, shape: null, sort: null, dir: null })}
        tabs={[{ value: 'round', label: 'Round', count: data ? round.length : undefined }, { value: 'fancy', label: 'Fancy', count: data ? fancy.length : undefined }]} />}>

      {error && !data ? <ErrorNote onRetry={() => void reload()}>The gauge could not be loaded. {error instanceof Error ? error.message : ''}</ErrorNote> : (
        <div className="flex flex-col gap-4">
          <div className={cn('grid gap-4', curve && 'xl:grid-cols-[minmax(0,1fr)_400px]')}>
            <QuickLookup text={lookup} onText={setLookup} asked={asked} hit={hit} inStock={asked ? stock.get(entryKey(asked.shape, asked.size)) : undefined} idle={idle} onAdd={addFromLookup}
              onShow={(shape, size) => { const e = entries.find(x => keyOf(x) === entryKey(shape, size)); if (e) showEntry(e); }} />
            {curve && (
              <div className="hidden min-w-0 md:flex [&>*]:flex-1">
                <GaugeCurve title={curveShape === 'ROUND' ? 'Weight by diameter' : `${titleCase(curveShape)} weight by face area`} xUnit={curveShape === 'ROUND' ? 'mm' : 'mm²'} points={curve} mark={mark}
                  onPick={id => { const e = entries.find(x => x._id === id); if (e) showEntry(e); }} />
              </div>
            )}
          </div>

          <Card pad={false}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3 py-2 md:px-4">
              <Input className="w-full sm:w-60" size="sm" prefix={<Search />} value={q} onChange={e => setQ(e.target.value)}
                placeholder={tab === 'round' ? 'Filter by diameter, e.g. 1.2' : 'Filter by shape or size, e.g. 5x3'} aria-label="Search the gauge"
                suffix={q ? <IconButton label="Clear search" size="xs" onClick={() => setQ('')}><X className="size-3.5" /></IconButton> : undefined} />
              <Segmented<Only> size="sm" value={only} onChange={v => setParams({ only: v === 'all' ? null : v })} options={[{ value: 'all', label: 'All' }, { value: 'stock', label: 'In stock' }, { value: 'norate', label: 'No rate' }]} />
              <p className="num ml-auto shrink-0 text-xs text-ink-3">{data ? (filtered ? `${rows.length} of ${scope.length}` : plural(rows.length, 'size')) : ''}</p>
            </div>

            {tab === 'fancy' && shapeCounts.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto border-b border-line px-3 py-2 md:hidden">
                <Chip active={!shapeFilter} count={fancy.length} onClick={() => setParams({ shape: null })}>All</Chip>
                {shapeCounts.map(([s, c]) => <Chip key={s} active={shapeFilter === s} count={c.n} onClick={() => setParams({ shape: shapeFilter === s ? null : s })}>{titleCase(s)}</Chip>)}
              </div>
            )}

            {missing.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-line px-3 py-2 text-xs md:px-4">
                <span className="flex items-center gap-1.5 font-medium text-warn"><span className="h-1.5 w-1.5 rounded-full bg-warn" />In stock but not in the gauge</span>
                <span className="hidden text-ink-3 sm:inline">Add the weight so these can be weighed and priced:</span>
                {missing.map((m, i) => (
                  <Button key={`${m.shape}|${m.size}`} size="xs" onClick={() => addFromLookup(m.shape, m.size)} title={`Add ${m.shape} ${m.size} to the gauge`}
                    className={cn('num gap-1 px-1.5 text-ink-2', allMissing || i < 3 ? 'inline-flex' : i < 6 ? 'hidden md:inline-flex' : 'hidden')}>
                    <Plus className="size-3 text-muted-foreground" />{tab === 'fancy' && !shapeFilter ? `${titleCase(m.shape)} ` : ''}{m.size}<span className="font-normal text-muted-foreground">{fmtNum(m.pcs)} pcs</span>
                  </Button>
                ))}
                {missing.length > 3 && (
                  <Button variant="ghost" size="xs" onClick={() => setAllMissing(v => !v)} className={cn('px-1.5 text-muted-foreground', missing.length <= 6 && 'md:hidden')}>
                    {allMissing ? 'Show fewer' : <><span className="md:hidden">+{missing.length - 3} more</span><span className="hidden md:inline">+{missing.length - 6} more</span></>}
                  </Button>
                )}
              </div>
            )}

            <div className={cn(tab === 'fancy' && 'md:grid md:grid-cols-[176px_minmax(0,1fr)]')}>
              {tab === 'fancy' && (
                <nav aria-label="Shapes" className="hidden border-r border-line md:block">
                  <div className="sticky top-[100px] flex flex-col gap-px p-2">
                    {[['', { n: fancy.length, pcs: 0 }] as const, ...shapeCounts].map(([s, c]) => {
                      const active = shapeFilter === s;
                      return (
                        <Button key={s || 'all'} variant="ghost" size="sm" aria-pressed={active} onClick={() => setParams({ shape: s || null, sort: null, dir: null })}
                          className={cn('h-[30px] w-full justify-start gap-2 px-2 text-sm font-normal', active ? 'bg-muted font-medium text-foreground' : 'text-ink-2')}>
                          <span className="min-w-0 flex-1 truncate text-left">{s ? titleCase(s) : 'All shapes'}</span>
                          {c.pcs > 0 && <span className="size-1.5 shrink-0 rounded-full bg-ok" title={`${fmtNum(c.pcs)} pcs in stock`} />}
                          <span className="num w-6 shrink-0 text-right text-xs font-normal text-muted-foreground">{c.n}</span>
                        </Button>
                      );
                    })}
                  </div>
                </nav>
              )}
              <div className="min-w-0">
                {firstLoad ? <div className="space-y-2 p-4">{Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="h-6" />)}</div>
                  : rows.length === 0 ? (
                    filtered
                      ? <EmptyState icon={<Search />} title="No sizes match" description="Try a different size, or clear the filters." action={<Button onClick={() => { setQText(''); setParams({ q: null, only: null }); }}>Clear filters</Button>} />
                      : <EmptyState icon={<Ruler />} title={tab === 'round' ? 'No round sizes yet' : shapeFilter ? `No ${titleCase(shapeFilter)} sizes yet` : 'No fancy sizes yet'} description="Add the weight of one stone for each size you use. Product stone weights are worked out from it."
                          action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => openAdd()}>Add entry</Button>} />
                  ) : <GaugeTable rows={rows} showShape={tab === 'fancy' && !shapeFilter} round={tab === 'round'} stock={stock} odd={odd} sort={sort} dir={dir} flashId={flashId} onSort={onSort} onSave={save} onDelete={remove} />}
              </div>
            </div>

            {rows.length > 0 && (
              <p className="border-t px-3 py-2 text-xs text-ink-3 md:px-4">
                <span className="hidden md:inline">Click a carat or a rate to change it, or move between cells with the arrow keys and just type. Enter saves and moves down, Tab moves on, Esc cancels. </span>
                <span className="md:hidden">Tap a carat or a rate to change it. </span>
                Changing a carat weight updates the stone weights of every product that uses that size.
              </p>
            )}
          </Card>
        </div>
      )}

      {draft && <AddGaugeDrawer initial={draft} entries={entries} onClose={() => setDraft(null)} onCreated={e => { toast.success(`${entryLabel(e)} added`); showEntry(e); }} />}
    </Page>
  );
}

export default function GaugePage() {
  return <Suspense fallback={null}><GaugeScreen /></Suspense>;
}
