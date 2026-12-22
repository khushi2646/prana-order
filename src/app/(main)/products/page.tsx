'use client';
import { Fragment, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowUpDown, Download, LayoutGrid, Layers, ListFilter, PackageSearch, Plus, Rows3, Search, Shapes, SquareCheck, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { getPref, prefetchProduct, setPref, useProduct, useProducts } from '@/lib/client';
import { CATEGORY_MAP, PRODUCT_STATUSES } from '@/lib/catalog';
import { fmtNum, plural, type ProductLite } from '@/lib/domain';
import { Badge, Button, Drawer, EmptyState, ErrorNote, Field, IconButton, Input, Menu, Page, Segmented, Select, Skeleton, Spinner, Tip, toast } from '@/components/kit';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import AddProductDrawer from '@/components/products/AddProductDrawer';
import { draftFromProduct, type ProductDraft } from '@/components/products/ProductFields';
import { GroupHead, ProductCard, ProductRow, ProductTableHead, TABLE_COLUMNS, changeStatus, exportProducts, statusItems, type ListHandlers } from '@/components/products/catalogue';
import { ActiveFilters, Facets, activeCount, type FilterActions } from '@/components/products/filters';
import QuickLook from '@/components/products/QuickLook';
import { useOrderLink } from '@/components/products/fromOrder';
import {
  GROUPS, SORTS, breakdown, buildHay, filterProducts, groupLabel, groupOf, groupRank, parseSort, sortLabel, sortParam, sorter,
  type Density, type Filters, type Group, type SortState, type View,
} from '@/components/products/model';

const PAGE = 60;

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    cb => { const m = window.matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(query).matches, () => false);
}
/** Height of an element, kept up to date (used to stack the sticky bars under each other). */
function useHeight(find: () => HTMLElement | null, fallback: number): number {
  const [h, setH] = useState(fallback);
  const finder = useRef(find);
  useLayoutEffect(() => {
    const el = finder.current(); if (!el) return;
    const ro = new ResizeObserver(() => setH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return h;
}

const itemEl = (id: string) => document.querySelector<HTMLElement>(`[data-pid="${CSS.escape(id)}"]`);
const focusItem = (el: HTMLElement | null) => { if (!el) return; (el.querySelector<HTMLElement>('a') ?? el).focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' }); };

function Catalogue() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const { data, error, isLoading, mutate: reload, byId } = useProducts();

  /** Update the query string in place: instant (no server round trip), shareable, and Back still leaves the page. */
  const write = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) { if (v == null || v === '') next.delete(k); else next.set(k, v); }
    const qs = next.toString();
    window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname);
  }, [pathname]);

  // ── View state: all of it lives in the URL ──────────────────────────────────
  // Search: what is being typed wins; the URL follows a moment later.
  const [typing, setTyping] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const q = typing ?? sp.get('q') ?? '';
  const onSearch = (v: string) => { setTyping(v); clearTimeout(timer.current); timer.current = setTimeout(() => write({ q: v.trim() }), 250); };
  useEffect(() => {
    const back = () => setTyping(null);
    window.addEventListener('popstate', back);
    return () => { window.removeEventListener('popstate', back); clearTimeout(timer.current); };
  }, []);

  const statusParam = sp.getAll('status').join(',');
  const statuses = useMemo(() => statusParam.split(',').map(s => s.trim()).filter(s => (PRODUCT_STATUSES as readonly string[]).includes(s)), [statusParam]);
  const category = sp.get('category') ?? '';
  const style = sp.get('style') ?? '';
  const look = sp.get('look') ?? '';
  const sortRaw = sp.get('sort');
  const sort = useMemo(() => parseSort(sortRaw), [sortRaw]);
  const setSort = useCallback((s: SortState) => write({ sort: sortParam(s) }), [write]);
  const groupRaw = sp.get('group') ?? '';
  const group: Group = GROUPS.some(x => x.value === groupRaw) ? (groupRaw as Group) : '';
  const [prefView, setPrefView] = useState<View>(() => getPref<View>('products-view', 'grid'));
  const viewRaw = sp.get('view');
  const view: View = viewRaw === 'grid' || viewRaw === 'table' ? viewRaw : prefView;
  const setView = (v: View) => { setPref('products-view', v); setPrefView(v); write({ view: v }); };
  // Remembered on this device, not in the link: how dense the grid is and whether the filter rail is open.
  const [densityPref, setDensityPref] = useState<Density>(() => getPref<Density>('products-density', 'comfortable'));
  const [rail, setRailState] = useState<boolean>(() => getPref('products-rail', true));
  const setRail = (v: boolean) => { setPref('products-rail', v); setRailState(v); };
  const [sheet, setSheet] = useState(false);
  const phone = useMedia('(max-width: 639px)');
  const density: Density = phone ? 'compact' : densityPref;

  // ── Filter, count, sort, group: all in the browser ──────────────────────────
  const all = useMemo(() => data ?? [], [data]);
  const hay = useMemo(() => buildHay(all), [all]);
  const filters = useMemo<Filters>(() => ({ q, statuses, category, style, look }), [q, statuses, category, style, look]);
  const { filtered, counts } = useMemo(() => filterProducts(all, hay, filters), [all, hay, filters]);

  const groups = useMemo(() => {
    const sorted = [...filtered].sort(sorter(sort));
    if (!group) return [{ key: '', items: sorted }];
    const map = new Map<string, ProductLite[]>();
    for (const p of sorted) { const k = groupOf(p, group); const list = map.get(k); if (list) list.push(p); else map.set(k, [p]); }
    return [...map.entries()].map(([key, items]) => ({ key, items })).sort((a, b) => groupRank(a.key, group) - groupRank(b.key, group) || a.key.localeCompare(b.key));
  }, [filtered, sort, group]);
  /** Everything that matches, in display order (what Export and "Select all" act on). */
  const ordered = useMemo(() => groups.flatMap(x => x.items), [groups]);

  // Groups can be folded away. Remembered until the grouping changes.
  const [folded, setFolded] = useState<{ group: Group; keys: Set<string> }>({ group, keys: new Set() });
  const closed = folded.group === group ? folded.keys : null;
  const toggleGroup = (key: string) => setFolded(f => {
    const keys = new Set(f.group === group ? f.keys : []);
    if (keys.has(key)) keys.delete(key); else keys.add(key);
    return { group, keys };
  });
  /** The rows that can actually be seen and stepped through: folded groups are left out. */
  const visible = useMemo(() => (closed?.size ? groups.filter(x => !closed.has(x.key)).flatMap(x => x.items) : ordered), [groups, ordered, closed]);

  const actions = useMemo<FilterActions>(() => ({
    toggleStatus: s => write({ status: (statuses.includes(s) ? statuses.filter(x => x !== s) : [...statuses, s]).join(',') }),
    setCategory: c => {
      const keep = !style || !c || all.some(p => p.category === c && p.style === style) || CATEGORY_MAP[c]?.styles.some(s => s.label === style);
      write({ category: c, style: keep ? style : null });
    },
    setStyle: s => write({ style: s }),
    setLook: l => write({ look: l }),
    clearSearch: () => { clearTimeout(timer.current); setTyping(null); write({ q: null }); },
    clearStatuses: () => write({ status: null }),
    clearAll: () => { clearTimeout(timer.current); setTyping(null); write({ q: null, status: null, category: null, style: null, look: null }); },
  }), [write, statuses, style, all]);
  const filterCount = activeCount(filters);
  const hasFilters = !!(q.trim() || filterCount);

  // ── Incremental rendering ───────────────────────────────────────────────────
  const signature = `${q}|${statusParam}|${category}|${style}|${look}|${sortRaw}|${group}|${view}`;
  const [shown, setShown] = useState({ signature, limit: PAGE });
  if (shown.signature !== signature) setShown({ signature, limit: PAGE });
  const limit = shown.signature === signature ? shown.limit : PAGE;
  const more = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = more.current; if (!el) return;
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) setShown(s => ({ ...s, limit: s.limit + PAGE })); },
      { root: view === 'table' ? scroller.current?.querySelector('[data-slot=table-container]') ?? null : document.getElementById('main'), rootMargin: '900px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [limit, visible.length, view]);

  // ── Selection ───────────────────────────────────────────────────────────────
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [selectMode, setSelectMode] = useState(false);
  const anchor = useRef<string | null>(null);
  const selected = useMemo(() => [...picked].map(id => byId.get(id)).filter((p): p is ProductLite => !!p), [picked, byId]);
  const selecting = selectMode || picked.size > 0;
  const select = useCallback((id: string, shift: boolean) => {
    const from = shift && anchor.current ? visible.findIndex(p => p._id === anchor.current) : -1;
    const to = visible.findIndex(p => p._id === id);
    anchor.current = id;
    setPicked(prev => {
      const next = new Set(prev);
      if (from !== -1 && to !== -1) for (let i = Math.min(from, to); i <= Math.max(from, to); i++) next.add(visible[i]._id);
      else if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, [visible]);
  const allSelected = ordered.length > 0 && ordered.every(p => picked.has(p._id));
  const toggleAll = () => setPicked(allSelected ? new Set() : new Set(ordered.map(p => p._id)));
  const clearSelection = () => { setPicked(new Set()); setSelectMode(false); };

  // ── Quick look ──────────────────────────────────────────────────────────────
  const [peekId, setPeekId] = useState<string | null>(() => sp.get('peek'));
  const setPeek = useCallback((id: string | null) => { setPeekId(id); write({ peek: id }); }, [write]);
  const peekIndex = peekId ? visible.findIndex(p => p._id === peekId) : -1;
  const peek = peekIndex === -1 ? null : visible[peekIndex];
  const peekTo = useCallback((i: number) => {
    const p = visible[i]; if (!p) return;
    if (i >= limit) setShown(s => ({ ...s, limit: i + PAGE }));
    setPeek(p._id);
  }, [visible, limit, setPeek]);
  // Keep the design being looked at in view as it changes (arrow keys, the panel's own buttons).
  useEffect(() => { if (peek) itemEl(peek._id)?.scrollIntoView({ block: 'nearest' }); }, [peek, limit]);

  // ── Add / duplicate ─────────────────────────────────────────────────────────
  const adding = sp.get('new') === '1';
  const fromId = sp.get('from') ?? '';
  const source = useProduct(fromId || null);
  const [copy, setCopy] = useState<{ id: string; draft: Partial<ProductDraft>; source: string } | null>(null);
  // The copy opens once a fresh version of the source design has arrived, and then stays as it was opened.
  if (fromId && copy?.id !== fromId && source.data?._id === fromId && !source.isValidating) setCopy({ id: fromId, draft: draftFromProduct(source.data), source: source.data.designNumber });
  if (!fromId && copy) setCopy(null);
  const sourceFailed = !!fromId && !!source.error && source.data?._id !== fromId;
  useEffect(() => {
    if (!sourceFailed) return;
    toast.error('That design could not be opened, so it was not copied.');
    write({ from: null });
  }, [sourceFailed, write]);
  // "Add to the catalogue" from an order line (a temporary T-number, or an old line without a design).
  const orderLink = useOrderLink(adding ? sp.get('fromOrder') ?? '' : '', sp.get('productCode') ?? '');
  const duplicate = useCallback((p: ProductLite) => { prefetchProduct(p._id); write({ from: p._id }); }, [write]);
  const open = useCallback((p: ProductLite) => router.push(`/products/${p._id}`), [router]);

  // Cards and rows get one stable set of handlers; the handlers read the latest state through this ref.
  const live = useRef({ select, selecting, setPeek, duplicate, open });
  useEffect(() => { live.current = { select, selecting, setPeek, duplicate, open }; });
  const handlers = useMemo<ListHandlers>(() => ({
    onActivate: (p: ProductLite, e: MouseEvent) => {
      const s = live.current;
      const isRow = (e.currentTarget as HTMLElement).tagName === 'TR';
      if (e.metaKey || e.ctrlKey || e.altKey || e.button !== 0) { if (isRow && (e.metaKey || e.ctrlKey)) window.open(`/products/${p._id}`, '_blank'); return; } // new tab: the browser's own behaviour
      if (e.shiftKey || s.selecting) { e.preventDefault(); window.getSelection()?.removeAllRanges(); s.select(p._id, e.shiftKey); return; }
      // Enter on a focused card, and any tap on a phone, goes straight to the design's page.
      if (e.detail === 0 || !window.matchMedia('(min-width: 768px)').matches) { if (isRow) s.open(p); return; }
      e.preventDefault();
      s.setPeek(p._id);
    },
    onSelect: (id, shift) => live.current.select(id, shift),
    onPeek: p => live.current.setPeek(p._id),
    onDuplicate: p => live.current.duplicate(p),
    onOpen: p => live.current.open(p),
  }), []);

  // ── Keyboard: arrows move between designs, Space = quick look, Enter = open, X = select, Esc = close ──
  const list = useRef<HTMLDivElement>(null);
  const keys = useRef({ peek, picked, setPeek, select, open, clearSelection, view });
  useEffect(() => { keys.current = { peek, picked, setPeek, select, open, clearSelection, view }; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (!t || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
      if (document.querySelector('[role="dialog"]')) return;
      const s = keys.current;
      const focused = t.closest<HTMLElement>('[data-pid]')?.dataset.pid ?? null;
      const cursor = s.peek?._id ?? focused;
      const onControl = !!t.closest('button, [role="checkbox"]');
      if (e.key.startsWith('Arrow')) {
        const els = [...(list.current?.querySelectorAll<HTMLElement>('[data-pid]') ?? [])];
        if (!els.length) return;
        const i = cursor ? els.findIndex(el => el.dataset.pid === cursor) : -1;
        let target: HTMLElement | undefined;
        if (i === -1) target = els[0];
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || s.view === 'table') target = els[i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1)];
        else {
          // Up / down in the grid: the nearest card in the next row, wherever group headers fall.
          const r = els[i].getBoundingClientRect(); const down = e.key === 'ArrowDown';
          let best = Infinity;
          for (const el of els) {
            const b = el.getBoundingClientRect();
            const dy = down ? b.top - r.top : r.top - b.top;
            if (dy < 8) continue;
            const score = dy * 4 + Math.abs(b.left - r.left);
            if (score < best) { best = score; target = el; }
          }
        }
        e.preventDefault();
        if (!target) return;
        if (s.peek) s.setPeek(target.dataset.pid ?? null);
        focusItem(target);
      } else if (e.key === ' ') {
        if (onControl || !cursor) return;
        e.preventDefault();
        s.setPeek(s.peek ? null : cursor);
      } else if (e.key === 'Enter') {
        if (onControl || t.tagName === 'A' || !s.peek) return;
        e.preventDefault(); s.open(s.peek);
      } else if (e.key === 'Escape') {
        if (s.peek) s.setPeek(null); else if (s.picked.size) s.clearSelection();
      } else if (e.key.toLowerCase() === 'x' && cursor) {
        e.preventDefault(); s.select(cursor, false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const searchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || (e.key === 'Enter' && visible.length)) {
      e.preventDefault();
      if (e.key === 'Enter' && window.matchMedia('(min-width: 768px)').matches) setPeek(visible[0]._id);
      focusItem(list.current?.querySelector<HTMLElement>('[data-pid]') ?? null);
    } else if (e.key === 'Escape' && q) { e.stopPropagation(); actions.clearSearch(); }
  };

  // ── Render ──────────────────────────────────────────────────────────────────
  const firstLoad = isLoading && !data;
  const desktop = typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;
  const top = useHeight(() => document.querySelector<HTMLElement>('#main header'), 52);
  const bar = useRef<HTMLDivElement>(null);
  const barHeight = useHeight(() => bar.current, 45);

  let left = limit;
  const sections: { key: string; total: number; items: ProductLite[]; all: ProductLite[]; open: boolean }[] = [];
  for (const x of groups) {
    const isOpen = !closed?.has(x.key);
    if (isOpen && left <= 0) break;
    const items = isOpen ? x.items.slice(0, left) : [];
    left -= items.length;
    sections.push({ key: x.key, total: x.items.length, items, all: x.items, open: isOpen });
  }
  const hasMore = visible.length > limit;
  const item = (p: ProductLite) => ({ p, selected: picked.has(p._id), selecting, active: peek?._id === p._id, h: handlers });
  const gridCols = density === 'compact' ? 'grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(156px,1fr))]' : 'grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(212px,1fr))]';
  const countText = data ? (hasFilters ? `${fmtNum(ordered.length)} of ${fmtNum(all.length)}` : plural(all.length, 'design')) : '';
  const sortItems = [
    ...(SORTS.some(s => s.col === sort.col && s.dir === sort.dir) ? [] : [{ label: sortLabel(sort), active: true, onSelect: () => {} }]),
    ...SORTS.map(s => ({ label: s.label, active: s.col === sort.col && s.dir === sort.dir, onSelect: () => setSort(s) })),
  ];
  const groupItems = GROUPS.map(x => ({ label: x.label, active: x.value === group, onSelect: () => write({ group: x.value }) }));
  const railShown = rail && !firstLoad;

  const bulk = selected.length > 0 && (
    <div className="pointer-events-auto flex max-w-full animate-rise-in items-center gap-1 overflow-x-auto rounded-lg bg-raised py-1.5 pl-3.5 pr-1.5 shadow-pop">
      <span className="num mr-1.5 shrink-0 text-sm font-semibold text-ink">{selected.length} selected</span>
      {!allSelected && <Button size="sm" variant="ghost" onClick={toggleAll}>Select all {fmtNum(ordered.length)}</Button>}
      <Menu align="start" items={statusItems(undefined, s => void changeStatus(selected, s), false).map(i => ({ ...i, active: false }))}
        trigger={toggle => <Button size="sm" onClick={toggle}>Change status</Button>} />
      <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={() => exportProducts(selected, 'products-selected')}>Export CSV</Button>
      <IconButton label="Clear selection (Esc)" onClick={clearSelection}><X className="h-4 w-4" /></IconButton>
    </div>
  );

  return (
    <Page title="Catalogue" width="full" className="p-0 md:p-0"
      actions={<>
        <Button icon={<Download className="h-4 w-4" />} disabled={!ordered.length} title="Export this list to CSV" aria-label="Export this list to CSV" onClick={() => exportProducts(ordered, hasFilters ? 'products-filtered' : 'products')}><span className="hidden sm:inline">Export CSV</span></Button>
        <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => write({ new: '1', from: null })}><span className="sm:hidden">Add</span><span className="hidden sm:inline">Add product</span></Button>
      </>}>
      <div className="flex items-start" style={{ '--top': `${top}px`, '--bar': `${barHeight}px` } as CSSProperties}>

        {/* Filters: a rail on wide screens */}
        {railShown && (
          <aside aria-label="Filters" className={cn('sticky top-(--top) hidden h-[calc(100dvh-var(--top))] w-[224px] shrink-0 overflow-y-auto border-r px-2 py-3', peek ? 'min-[1440px]:block' : 'lg:block')}>
            <Facets all={all} filters={filters} counts={counts} actions={actions} />
          </aside>
        )}

        <div className="min-w-0 flex-1">
          {/* Toolbar */}
          <div ref={bar} className="sticky top-[var(--top)] z-10 border-b border-line bg-canvas/90 backdrop-blur-md">
            <div className="flex h-11 items-center gap-1.5 px-3 md:px-4">
              <Tip label={rail ? 'Hide filters' : 'Show filters'}>
                <Button size="sm" variant="ghost" aria-label={rail ? 'Hide filters' : 'Show filters'} aria-pressed={rail} onClick={() => setRail(!rail)}
                  icon={<ListFilter className="size-3.5" />} className={cn('hidden shrink-0 px-2 lg:inline-flex', rail && 'text-foreground')}>
                  {!rail && <>Filters{filterCount > 0 && <Badge tone="brand" className="num h-4 rounded-sm bg-primary px-1 text-primary-foreground">{filterCount}</Badge>}</>}
                </Button>
              </Tip>
              <Button size="sm" aria-label="Filters" onClick={() => setSheet(true)} icon={<ListFilter className="size-3.5" />} className="shrink-0 px-2 lg:hidden">
                <span className="hidden sm:inline">Filters</span>{filterCount > 0 && <Badge tone="brand" className="num h-4 rounded-sm bg-primary px-1 text-primary-foreground">{filterCount}</Badge>}
              </Button>
              <Input size="sm" className="min-w-0 flex-1 md:max-w-[300px]" prefix={<Search />} value={q} autoFocus={desktop && !adding && !fromId} placeholder="Search number, category, style…" aria-label="Search products"
                onChange={e => onSearch(e.target.value)} onKeyDown={searchKey}
                suffix={q ? <Button variant="ghost" size="xs" aria-label="Clear search" onClick={actions.clearSearch} className="-mr-1 size-5 p-0 text-muted-foreground"><X className="size-3.5" /></Button> : undefined} />
              {data && <p className={cn('num ml-1.5 hidden shrink-0 text-sm text-ink-3', peek ? '2xl:block' : 'md:block')} aria-live="polite">{countText}</p>}

              <div className="ml-auto flex shrink-0 items-center gap-0.5">
                <Button size="sm" variant={selectMode ? 'soft' : 'ghost'} className="px-2 md:hidden" aria-pressed={selectMode} aria-label="Select designs" onClick={() => (selectMode ? clearSelection() : setSelectMode(true))}><SquareCheck className="h-4 w-4" /></Button>
                <Menu items={groupItems} trigger={(toggle, isOpen) => (
                  <Button size="sm" variant="ghost" aria-expanded={isOpen} title="Group the list" onClick={toggle} icon={<Layers className="h-3.5 w-3.5" />} className={cn('px-2 max-sm:hidden', group && 'text-foreground')}>
                    <span className={cn('hidden', !peek && 'xl:inline')}>{group ? GROUPS.find(x => x.value === group)?.label : 'Group'}</span>
                  </Button>
                )} />
                <Menu items={sortItems} trigger={(toggle, isOpen) => (
                  <Button size="sm" variant="ghost" aria-expanded={isOpen} title={`Sort: ${sortLabel(sort)}`} onClick={toggle} icon={<ArrowUpDown className="h-3.5 w-3.5" />} className="px-2 max-sm:hidden">
                    <span className={cn('hidden', !peek && 'xl:inline')}>{sortLabel(sort)}</span>
                  </Button>
                )} />
                {view === 'grid' && (
                  <Segmented size="sm" className="ml-1 hidden sm:inline-flex" value={densityPref} onChange={v => { setPref('products-density', v); setDensityPref(v); }}
                    options={[
                      { value: 'comfortable', label: <span className="sr-only">Comfortable</span>, icon: <span title="Comfortable: larger cards with every number" className="flex"><DensityIcon n={2} /></span> },
                      { value: 'compact', label: <span className="sr-only">Compact</span>, icon: <span title="Compact: more designs on screen" className="flex"><DensityIcon n={3} /></span> },
                    ]} />
                )}
                <Segmented size="sm" className="ml-1" value={view} onChange={setView}
                  options={[{ value: 'grid', label: <span className="sr-only">Grid</span>, icon: <span title="Grid" className="flex"><LayoutGrid className="h-3.5 w-3.5" /></span> }, { value: 'table', label: <span className="sr-only">Table</span>, icon: <span title="Table" className="flex"><Rows3 className="h-3.5 w-3.5" /></span> }]} />
              </div>
            </div>
            <ActiveFilters filters={filters} actions={actions} className="overflow-x-auto px-3 pb-2 md:px-4" />
          </div>

          {/* List */}
          <div ref={list}>
            {error && !data ? <div className="p-4"><ErrorNote onRetry={() => void reload()}>The catalogue could not be loaded. {error instanceof Error ? error.message : ''}</ErrorNote></div>
              : firstLoad ? (
                <div className={cn('grid gap-3 p-4 md:p-5', gridCols)}>
                  {Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="aspect-[4/5] rounded-lg" />)}
                </div>
              ) : all.length === 0 ? (
                <EmptyState icon={<Shapes />} title="No products yet" description="Add the first design to start the catalogue."
                  action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => write({ new: '1' })}>Add product</Button>} />
              ) : ordered.length === 0 ? (
                <EmptyState icon={<PackageSearch />} title="No designs match" description="Try a different search or remove a filter." action={<Button onClick={actions.clearAll}>Clear all filters</Button>} />
              ) : view === 'grid' ? (
                <div className={cn('px-3 pb-5 md:px-5', group ? 'pt-1' : 'pt-3 md:pt-5')}>
                  <p className="num mb-2 text-xs text-ink-3 md:hidden">{countText}{hasFilters ? ' designs' : ''}</p>
                  {sections.map(s => (
                    <section key={s.key} className={cn(group && 'mb-2')}>
                      {group && (
                        <div className="sticky top-[calc(var(--top)+var(--bar))] z-[5] -mx-3 mb-2 border-b border-line bg-canvas/95 px-3 backdrop-blur-md md:-mx-5 md:px-5">
                          <GroupHead label={groupLabel(s.key, group)} total={s.total} split={breakdown(s.all, group)} open={s.open} onToggle={() => toggleGroup(s.key)} />
                        </div>
                      )}
                      {s.open && <div className={cn('grid gap-3', gridCols, group && 'pb-3')}>{s.items.map(p => <ProductCard key={p._id} {...item(p)} density={density} />)}</div>}
                    </section>
                  ))}
                  {hasMore && <div ref={more} className="flex h-16 items-center justify-center text-sm text-ink-3">Showing {fmtNum(Math.min(limit, visible.length))} of {fmtNum(visible.length)}…</div>}
                  {bulk && <div className="pointer-events-none sticky bottom-16 z-30 mt-4 flex justify-center md:bottom-4">{bulk}</div>}
                </div>
              ) : (
                <div className="relative min-h-[calc(100dvh-var(--top)-var(--bar)-104px)] md:min-h-[calc(100dvh-var(--top)-var(--bar))]">
                  {/* shadcn's Table brings its own scroll box: it is given the height here so the header and first column can stick to it. */}
                  <div ref={scroller} className="*:data-[slot=table-container]:max-h-[calc(100dvh-var(--top)-var(--bar)-104px)] *:data-[slot=table-container]:overflow-auto *:data-[slot=table-container]:overscroll-contain md:*:data-[slot=table-container]:max-h-[calc(100dvh-var(--top)-var(--bar))]">
                    <Table className="w-auto min-w-full border-separate border-spacing-0">
                      <ProductTableHead allSelected={allSelected} someSelected={picked.size > 0} onToggleAll={toggleAll} sort={sort} onSort={setSort} />
                      <TableBody>
                        {sections.map(s => (
                          <Fragment key={s.key}>
                            {group && (
                              <TableRow className="border-0 hover:bg-transparent">
                                <TableCell colSpan={TABLE_COLUMNS} className="sticky top-9 z-[5] h-9 border-b bg-muted p-0">
                                  <div className="sticky left-0 w-fit max-w-[90vw] px-3"><GroupHead label={groupLabel(s.key, group)} total={s.total} split={breakdown(s.all, group)} open={s.open} onToggle={() => toggleGroup(s.key)} /></div>
                                </TableCell>
                              </TableRow>
                            )}
                            {s.items.map(p => <ProductRow key={p._id} {...item(p)} />)}
                          </Fragment>
                        ))}
                        {hasMore && (
                          <TableRow className="border-0 hover:bg-transparent">
                            <TableCell colSpan={TABLE_COLUMNS} className="h-12 p-0"><div ref={more} className="sticky left-0 flex h-12 w-[min(100vw,60rem)] items-center justify-center text-sm text-muted-foreground">Showing {fmtNum(Math.min(limit, visible.length))} of {fmtNum(visible.length)}…</div></TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  {bulk && <div className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center px-3">{bulk}</div>}
                </div>
              )}
          </div>
        </div>

        {/* Quick look: docked beside the list on wide screens, over it on smaller ones */}
        {peek && (
          <>
            <div className="fixed inset-0 z-30 animate-fade-in bg-black/30 xl:hidden" onClick={() => setPeek(null)} />
            <QuickLook p={peek} index={peekIndex} total={visible.length} onClose={() => setPeek(null)} onDuplicate={duplicate}
              onPrev={peekIndex > 0 ? () => peekTo(peekIndex - 1) : undefined} onNext={peekIndex < visible.length - 1 ? () => peekTo(peekIndex + 1) : undefined}
              className="fixed inset-x-0 bottom-14 top-12 z-40 shadow-pop md:inset-y-0 md:left-auto md:right-0 md:w-[440px] xl:sticky xl:top-[var(--top)] xl:z-0 xl:h-[calc(100dvh-var(--top))] xl:w-[400px] xl:shrink-0 xl:border-l xl:border-line xl:shadow-none 2xl:w-[440px]" />
          </>
        )}
      </div>

      {/* Filters on phones and tablets */}
      <Drawer open={sheet} onClose={() => setSheet(false)} width="sm" title="Filters" subtitle={countText ? `${countText}${hasFilters ? ' designs' : ''}` : undefined}
        footer={<>
          {hasFilters && <Button className="mr-auto" variant="ghost" onClick={actions.clearAll}>Clear all</Button>}
          <Button variant="primary" onClick={() => setSheet(false)}>Show {plural(ordered.length, 'design')}</Button>
        </>}>
        <div className="mb-5 grid grid-cols-2 gap-3">
          <Field label="Sort">
            <Select aria-label="Sort" value={sortParam(sort) ?? 'newest'} onChange={e => write({ sort: e.target.value === 'newest' ? null : e.target.value })}
              options={[...SORTS.map(s => ({ value: s.value, label: s.label })), ...(SORTS.some(s => s.col === sort.col && s.dir === sort.dir) ? [] : [{ value: sortParam(sort) ?? '', label: sortLabel(sort) }])]} />
          </Field>
          <Field label="Group by">
            <Select aria-label="Group by" value={group} onChange={e => write({ group: e.target.value })} options={GROUPS} />
          </Field>
        </div>
        <Facets all={all} filters={filters} counts={counts} actions={actions} className="-mx-2" />
      </Drawer>

      {fromId && !copy && !sourceFailed && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center md:bottom-6">
          <span className="flex items-center gap-2 rounded-lg bg-raised px-3 py-2 text-sm text-ink-2 shadow-pop"><Spinner />Making a copy…</span>
        </div>
      )}
      {copy ? <AddProductDrawer key={`copy:${copy.id}`} initial={copy.draft} copyOf={copy.source} onClose={() => write({ new: null, from: null })} />
        : adding && !fromId && orderLink ? (orderLink.ready && <AddProductDrawer key="order" order={orderLink} onClose={() => router.push(orderLink.orderHref)} />)
        : adding && !fromId ? <AddProductDrawer key="new" onClose={() => write({ new: null, from: null })} /> : null}
    </Page>
  );
}

/** Tiny "n columns" glyph for the density switch. */
function DensityIcon({ n }: { n: number }) {
  return (
    <svg viewBox="0 0 14 14" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      {Array.from({ length: n }, (_, i) => { const w = (12 - (n - 1) * 1.5) / n; return <rect key={i} x={1 + i * (w + 1.5)} y={2} width={w} height={10} rx={1} />; })}
    </svg>
  );
}

export default function ProductsPage() {
  return <Suspense fallback={null}><Catalogue /></Suspense>;
}
