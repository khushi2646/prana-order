'use client';
import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Download, LayoutGrid, PackageSearch, Plus, Rows3, Search, Shapes, X } from 'lucide-react';
import { api, getPref, setPref, useProducts } from '@/lib/client';
import { CATEGORIES, CATEGORY_MAP, PRODUCT_STATUSES } from '@/lib/catalog';
import { LOOK_SIZES, designNum, fmtNum, plural, type Product, type ProductLite } from '@/lib/domain';
import { Button, Chip, EmptyState, ErrorNote, IconButton, Input, Menu, Page, Segmented, Select, Skeleton, toast } from '@/components/ui';
import AddProductDrawer from '@/components/products/AddProductDrawer';
import { draftFromProduct, type ProductDraft } from '@/components/products/ProductFields';
import { ProductCard, ProductRow, ProductTableHead, TABLE_COLUMNS, changeStatus, exportProducts, statusItems, type ItemActions } from '@/components/products/catalogue';

// ── View state (all of it lives in the URL) ───────────────────────────────────

type Sort = 'newest' | 'oldest' | 'updated' | 'num-desc' | 'num-asc';
type Group = '' | 'category' | 'style' | 'look';
type View = 'grid' | 'table';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'newest', label: 'Newest' }, { value: 'oldest', label: 'Oldest' }, { value: 'updated', label: 'Recently updated' },
  { value: 'num-desc', label: 'Design number, high to low' }, { value: 'num-asc', label: 'Design number, low to high' },
];
const GROUPS: { value: Group; label: string }[] = [
  { value: '', label: 'No grouping' }, { value: 'category', label: 'Group by category' }, { value: 'style', label: 'Group by style' }, { value: 'look', label: 'Group by look size' },
];
/** Old links used az / za for the design-number sorts. */
const SORT_ALIAS: Record<string, Sort> = { az: 'num-desc', za: 'num-asc' };
const PAGE = 60;
const NONE = 'none';

const statusOf = (p: ProductLite) => p.status || 'Pending';
const lookOf = (p: ProductLite) => p.lookSize || NONE;
const byNumber = (a: ProductLite, b: ProductLite) => designNum(a.designNumber) - designNum(b.designNumber) || a.designNumber.localeCompare(b.designNumber);
const SORTERS: Record<Sort, (a: ProductLite, b: ProductLite) => number> = {
  newest: (a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''),
  oldest: (a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''),
  updated: (a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''),
  'num-desc': (a, b) => byNumber(b, a),
  'num-asc': byNumber,
};

function groupOf(p: ProductLite, group: Group): string {
  return group === 'category' ? p.category || '' : group === 'style' ? p.style || '' : group === 'look' ? p.lookSize || '' : '';
}
function groupLabel(key: string, group: Group): string {
  return key || (group === 'category' ? 'No category' : group === 'style' ? 'No style' : 'Look size not set');
}
function groupRank(key: string, group: Group): number {
  if (!key) return 9999;
  const list: readonly string[] = group === 'category' ? CATEGORIES : group === 'look' ? LOOK_SIZES : [];
  const i = list.indexOf(key);
  return i === -1 ? 999 : i;
}
/** "Ring 12 · Earrings 9 · …": how a group splits on the other axis. */
function breakdown(items: ProductLite[], group: Group): string {
  const by: Group = group === 'look' ? 'category' : 'look';
  const counts = new Map<string, number>();
  for (const p of items) { const k = groupOf(p, by); counts.set(k, (counts.get(k) ?? 0) + 1); }
  const rows = [...counts.entries()].sort((a, b) => (by === 'look' ? groupRank(a[0], by) - groupRank(b[0], by) : b[1] - a[1] || a[0].localeCompare(b[0])));
  if (by === 'look' && rows.length === 1 && !rows[0][0]) return '';
  return rows.map(([k, n]) => `${k || (by === 'look' ? 'Not set' : 'No category')} ${n}`).join(' · ');
}

// ── Page ──────────────────────────────────────────────────────────────────────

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
  const sortRaw = sp.get('sort') ?? '';
  const sort: Sort = SORT_ALIAS[sortRaw] ?? (SORTS.some(s => s.value === sortRaw) ? (sortRaw as Sort) : 'newest');
  const groupRaw = sp.get('group') ?? '';
  const group: Group = GROUPS.some(x => x.value === groupRaw) ? (groupRaw as Group) : '';
  const [prefView, setPrefView] = useState<View>(() => getPref<View>('products-view', 'grid'));
  const viewRaw = sp.get('view');
  const view: View = viewRaw === 'grid' || viewRaw === 'table' ? viewRaw : prefView;
  const setView = (v: View) => { setPref('products-view', v); setPrefView(v); write({ view: v }); };

  // ── Filter, count, sort, group: all in the browser ──────────────────────────
  const all = useMemo(() => data ?? [], [data]);
  const hay = useMemo(() => new Map(all.map(p => [p._id, `${p.designNumber} ${p.category ?? ''} ${p.style ?? ''} ${p.queueCode ?? ''} ${(p.styles ?? []).join(' ')} ${p.size ?? ''} ${p.lookSize ?? ''} ${statusOf(p)}`.toLowerCase()])), [all]);

  const { filtered, counts } = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const out: ProductLite[] = [];
    const c = { status: new Map<string, number>(), category: new Map<string, number>(), style: new Map<string, number>(), look: new Map<string, number>() };
    const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
    for (const p of all) {
      if (words.length) { const h = hay.get(p._id) ?? ''; if (!words.every(w => h.includes(w))) continue; }
      const okStatus = !statuses.length || statuses.includes(statusOf(p));
      const okCategory = !category || p.category === category;
      const okStyle = !style || p.style === style;
      const okLook = !look || lookOf(p) === look;
      // Each filter's counts ignore that filter itself, so the numbers show what picking an option would give.
      if (okCategory && okStyle && okLook) bump(c.status, statusOf(p));
      if (okStatus && okStyle && okLook) bump(c.category, p.category || '');
      if (okStatus && okCategory && okLook) bump(c.style, p.style || '');
      if (okStatus && okCategory && okStyle) bump(c.look, lookOf(p));
      if (okStatus && okCategory && okStyle && okLook) out.push(p);
    }
    return { filtered: out, counts: c };
  }, [all, hay, q, statuses, category, style, look]);

  const groups = useMemo(() => {
    const sorted = [...filtered].sort(SORTERS[sort]);
    if (!group) return [{ key: '', items: sorted }];
    const map = new Map<string, ProductLite[]>();
    for (const p of sorted) { const k = groupOf(p, group); const list = map.get(k); if (list) list.push(p); else map.set(k, [p]); }
    return [...map.entries()].map(([key, items]) => ({ key, items })).sort((a, b) => groupRank(a.key, group) - groupRank(b.key, group) || a.key.localeCompare(b.key));
  }, [filtered, sort, group]);
  const ordered = useMemo(() => groups.flatMap(x => x.items), [groups]);

  // Style choices follow the category; without one, every style that is actually in use.
  const styleOptions = useMemo(() => {
    const present = [...new Set(all.filter(p => p.style && (!category || p.category === category)).map(p => p.style as string))];
    const known = category ? (CATEGORY_MAP[category]?.styles ?? []).map(s => s.label) : [];
    const list = category ? [...known, ...present.filter(s => !known.includes(s)).sort()] : present.sort();
    if (style && !list.includes(style)) list.unshift(style);
    return list.map(s => ({ value: s, label: `${s} (${counts.style.get(s) ?? 0})` }));
  }, [all, category, style, counts]);
  const categoryOptions = useMemo(() => {
    const extra = [...new Set(all.map(p => p.category).filter((c): c is string => !!c && !CATEGORIES.includes(c)))].sort();
    return [...CATEGORIES, ...extra].map(c => ({ value: c, label: `${c} (${counts.category.get(c) ?? 0})` }));
  }, [all, counts]);
  const lookOptions = [...LOOK_SIZES.map(v => ({ value: v as string, label: `${v} (${counts.look.get(v) ?? 0})` })), { value: NONE, label: `Not set (${counts.look.get(NONE) ?? 0})` }];

  const onCategory = (c: string) => {
    const keep = !style || !c || all.some(p => p.category === c && p.style === style) || CATEGORY_MAP[c]?.styles.some(s => s.label === style);
    write({ category: c, style: keep ? style : null });
  };
  const toggleStatus = (s: string) => write({ status: (statuses.includes(s) ? statuses.filter(x => x !== s) : [...statuses, s]).join(',') });
  const hasFilters = !!(q || statuses.length || category || style || look);
  const clearAll = () => { clearTimeout(timer.current); setTyping(null); write({ q: null, status: null, category: null, style: null, look: null }); };

  // ── Incremental rendering ───────────────────────────────────────────────────
  const signature = `${q}|${statusParam}|${category}|${style}|${look}|${sort}|${group}|${view}`;
  const [shown, setShown] = useState({ signature, limit: PAGE });
  if (shown.signature !== signature) setShown({ signature, limit: PAGE });
  const limit = shown.signature === signature ? shown.limit : PAGE;
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = more.current; if (!el) return;
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) setShown(s => ({ ...s, limit: s.limit + PAGE })); },
      { root: document.getElementById('main'), rootMargin: '900px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [limit, ordered.length, view]);

  // ── Selection ───────────────────────────────────────────────────────────────
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const anchor = useRef<string | null>(null);
  const selected = useMemo(() => [...picked].map(id => byId.get(id)).filter((p): p is ProductLite => !!p), [picked, byId]);
  const onSelect = useCallback((id: string, shift: boolean) => {
    const from = shift && anchor.current ? ordered.findIndex(p => p._id === anchor.current) : -1;
    const to = ordered.findIndex(p => p._id === id);
    anchor.current = id;
    setPicked(prev => {
      const next = new Set(prev);
      if (from !== -1 && to !== -1) for (let i = Math.min(from, to); i <= Math.max(from, to); i++) next.add(ordered[i]._id);
      else if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, [ordered]);
  const allSelected = ordered.length > 0 && ordered.every(p => picked.has(p._id));
  const toggleAll = () => setPicked(allSelected ? new Set() : new Set(ordered.map(p => p._id)));

  // ── Add / duplicate ─────────────────────────────────────────────────────────
  const adding = sp.get('new') === '1';
  const [copy, setCopy] = useState<{ key: string; draft: Partial<ProductDraft>; source: string } | null>(null);
  const copies = useRef(0);
  const onDuplicate = useCallback(async (p: ProductLite) => {
    try {
      const full = await api<Product>(`/api/products/${p._id}`);
      setCopy({ key: `${full._id}:${++copies.current}`, draft: draftFromProduct(full), source: full.designNumber });
    } catch (e) { toast.error(e); }
  }, []);
  const onOpen = useCallback((p: ProductLite) => router.push(`/products/${p._id}`), [router]);
  const actions = (p: ProductLite): ItemActions => ({ selected: picked.has(p._id), selecting: picked.size > 0, onSelect, onDuplicate: x => void onDuplicate(x), onOpen });

  // ── Render ──────────────────────────────────────────────────────────────────
  const firstLoad = isLoading && !data;
  const desktop = typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;

  let left = limit;
  const sections: { key: string; total: number; items: ProductLite[]; all: ProductLite[] }[] = [];
  for (const x of groups) { if (left <= 0) break; const items = x.items.slice(0, left); left -= items.length; sections.push({ key: x.key, total: x.items.length, items, all: x.items }); }
  const hasMore = ordered.length > limit;

  const groupHead = (s: (typeof sections)[number]): ReactNode => {
    const split = breakdown(s.all, group);
    return (
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h2 className="flex items-center gap-2 text-md font-semibold text-ink">{groupLabel(s.key, group)}<span className="num rounded-full bg-sunken px-1.5 text-2xs font-medium text-ink-3">{s.total}</span></h2>
        {split && <p className="num min-w-0 truncate text-xs text-ink-3">{split}</p>}
      </div>
    );
  };

  return (
    <Page title="Products" subtitle={data ? `${fmtNum(all.length)} ${all.length === 1 ? 'design' : 'designs'} in the catalogue` : undefined}
      actions={<>
        <Button icon={<Download className="h-4 w-4" />} disabled={!ordered.length} title="Export this list to CSV" aria-label="Export this list to CSV" onClick={() => exportProducts(ordered, hasFilters ? 'products-filtered' : 'products')}><span className="hidden sm:inline">Export CSV</span></Button>
        <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => write({ new: '1' })}>Add product</Button>
      </>}>

      {/* Filters */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Input className="w-full sm:min-w-[200px] sm:flex-1" prefix={<Search />} value={q} autoFocus={desktop && !adding} placeholder="Search design number, category, style…" aria-label="Search products"
            onChange={e => onSearch(e.target.value)}
            suffix={q ? <button type="button" aria-label="Clear search" onClick={() => { clearTimeout(timer.current); setTyping(null); write({ q: null }); }} className="flex text-ink-3 hover:text-ink"><X className="h-4 w-4" /></button> : undefined} />
          <div className="grid w-full grid-cols-2 gap-2 sm:contents">
            <Select className="sm:w-40" aria-label="Category" value={category} onChange={e => onCategory(e.target.value)} placeholder="All categories" options={categoryOptions} />
            <Select className="sm:w-40" aria-label="Style" value={style} onChange={e => write({ style: e.target.value })} placeholder="All styles" options={styleOptions} />
            <Select className="sm:w-36" aria-label="Look size" value={look} onChange={e => write({ look: e.target.value })} placeholder="All look sizes" options={lookOptions} />
            <Select className="sm:w-44" aria-label="Group by" value={group} onChange={e => write({ group: e.target.value })} options={GROUPS} />
            <Select className="col-span-2 sm:w-60" aria-label="Sort" value={sort} onChange={e => write({ sort: e.target.value === 'newest' ? null : e.target.value })} options={SORTS} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {PRODUCT_STATUSES.map(s => <Chip key={s} active={statuses.includes(s)} count={counts.status.get(s) ?? 0} onClick={() => toggleStatus(s)}>{s}</Chip>)}
          {hasFilters && <Button variant="ghost" size="sm" icon={<X className="h-3.5 w-3.5" />} onClick={clearAll}>Clear all</Button>}
          <div className="ml-auto flex items-center gap-3">
            {data && <p className="num text-sm text-ink-3">{hasFilters ? `${fmtNum(ordered.length)} of ${fmtNum(all.length)} designs` : plural(all.length, 'design')}</p>}
            <Segmented size="sm" value={view} onChange={setView}
              options={[{ value: 'grid', label: 'Grid', icon: <LayoutGrid /> }, { value: 'table', label: 'Table', icon: <Rows3 /> }]} />
          </div>
        </div>
      </div>

      {/* List */}
      <div className="mt-4">
        {error && !data ? <ErrorNote onRetry={() => void reload()}>The catalogue could not be loaded. {error instanceof Error ? error.message : ''}</ErrorNote>
          : firstLoad ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
              {Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="aspect-[3/4] rounded-lg" />)}
            </div>
          ) : all.length === 0 ? (
            <EmptyState icon={<Shapes />} title="No products yet" description="Add the first design to start the catalogue."
              action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => write({ new: '1' })}>Add product</Button>} />
          ) : ordered.length === 0 ? (
            <EmptyState icon={<PackageSearch />} title="No designs match" description="Try a different search or remove a filter." action={<Button onClick={clearAll}>Clear all filters</Button>} />
          ) : view === 'grid' ? (
            <div className="space-y-6">
              {sections.map(s => (
                <section key={s.key}>
                  {group && <div className="mb-2.5">{groupHead(s)}</div>}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                    {s.items.map(p => <ProductCard key={p._id} p={p} a={actions(p)} />)}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="card overflow-x-auto">
              <table className="table min-w-[980px] [&_td]:px-2.5 [&_th]:px-2.5">
                <ProductTableHead allSelected={allSelected} onToggleAll={toggleAll} />
                <tbody>
                  {sections.map(s => (
                    <Fragment key={s.key}>
                      {group && <tr className="hover:[&>td]:!bg-sunken/70"><td colSpan={TABLE_COLUMNS} className="!bg-sunken/70 !py-1.5">{groupHead(s)}</td></tr>}
                      {s.items.map(p => <ProductRow key={p._id} p={p} a={actions(p)} />)}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        {hasMore && <div ref={more} className="flex h-16 items-center justify-center text-sm text-ink-3">Showing {fmtNum(limit)} of {fmtNum(ordered.length)}…</div>}
      </div>

      {/* Bulk bar */}
      {selected.length > 0 && (
        <div className="pointer-events-none sticky bottom-16 z-30 mt-6 flex justify-center">
          <div className="pointer-events-auto flex max-w-full animate-rise-in items-center gap-1 overflow-x-auto rounded-lg border border-line bg-raised py-1.5 pl-3.5 pr-1.5 shadow-pop">
            <span className="num mr-1.5 shrink-0 text-sm font-semibold text-ink">{selected.length} selected</span>
            {!allSelected && <Button size="sm" variant="ghost" onClick={toggleAll}>Select all {fmtNum(ordered.length)}</Button>}
            <Menu align="start" items={statusItems(undefined, s => void changeStatus(selected, s), false).map(i => ({ ...i, active: false }))}
              trigger={toggle => <Button size="sm" onClick={toggle}>Change status</Button>} />
            <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={() => exportProducts(selected, 'products-selected')}>Export CSV</Button>
            <IconButton label="Clear selection" onClick={() => setPicked(new Set())}><X className="h-4 w-4" /></IconButton>
          </div>
        </div>
      )}

      {(adding || copy) && (
        <AddProductDrawer key={copy ? copy.key : 'new'} initial={copy?.draft} copyOf={copy?.source} onClose={() => { setCopy(null); write({ new: null }); }} />
      )}
    </Page>
  );
}

export default function ProductsPage() {
  return <Suspense fallback={null}><Catalogue /></Suspense>;
}
