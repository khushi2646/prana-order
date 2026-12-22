'use client';
import { Suspense, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { ArrowUpDown, Crosshair, Download, Flame, KanbanSquare, List, PanelRight, Plus, Shapes, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { getPref, setPref, useOrders, useProducts } from '@/lib/client';
import {
  STAGES, activeProducts, downloadCsv, dueState, fmtDate, isOrderClosed, orderProgress, plural, stageMeta, todayInput, type Order,
} from '@/lib/domain';
import { Button, Card, ErrorNote, IconButton, Kbd, Page, Skeleton, Tabs, toneDot } from '@/components/kit';
import { dueText } from '@/components/domain';
import NewOrderDrawer from '@/components/orders/NewOrderDrawer';
import { Board } from '@/components/orders-list/Board';
import { LinesView } from '@/components/orders-list/LinesView';
import { OrderPreview } from '@/components/orders-list/OrderPreview';
import { OrdersList } from '@/components/orders-list/OrdersList';
import { DatesFilter, FilterMenu, PillTabs, SearchBox, ToggleButton, Toolbar, ToolbarRow, ToolbarSide, goldText, useMedia, useSearchText, type Pill } from '@/components/orders-list/parts';
import {
  byUrgency, filterOrders, flattenLines, groupByDue, groupLines, isDueThisWeek, isLate, lineMatches, lineTitle, stonePieces, useOrdersQuery,
  type GroupKey, type Line, type OrderGroup, type QueryPatch, type SortKey, type StatusFilter, type TypeFilter, type View,
} from '@/components/orders-list/query';

const TYPE_OPTIONS: { value: TypeFilter | 'all'; label: string }[] = [{ value: 'all', label: 'All types' }, { value: 'customer', label: 'Customer' }, { value: 'stock', label: 'Stock' }];
const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'due', label: 'Delivery date' }, { value: 'new', label: 'Newest first' }, { value: 'updated', label: 'Recently updated' }, { value: 'customer', label: 'Customer A–Z' },
];
const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [{ value: 'open', label: 'Open orders' }, { value: 'closed', label: 'Closed orders' }, { value: 'all', label: 'All orders' }];
const GROUP_OPTIONS: { value: GroupKey; label: string }[] = [{ value: 'due', label: 'By delivery' }, { value: 'stage', label: 'By stage' }, { value: 'order', label: 'By order' }, { value: 'none', label: 'No grouping' }];
const CLEAR: QueryPatch = { q: null, type: null, status: null, urgent: null, due: null, of: null, ot: null, df: null, dt: null, stage: null, o: null };

function exportOrders(rows: Order[]) {
  downloadCsv(`orders-${todayInput()}.csv`, [
    ['Order', 'Status', 'Type', 'Customer', 'Phone', 'Urgent', 'Products', 'Progress %', ...STAGES.map(s => s.label), 'Order date', 'Delivery date', 'Due', 'Target budget', 'Gold rate fixed', 'Fixed gold rate', 'Remarks', 'Last updated'],
    ...rows.map(o => {
      const live = activeProducts(o.products), closed = isOrderClosed(o);
      return [
        o.orderId, closed ? 'Closed' : 'Open', o.orderType === 'customer' ? 'Customer' : 'Stock', o.customerName, o.phoneNumber ?? '', o.isUrgent ? 'Yes' : 'No',
        live.length, orderProgress(o), ...STAGES.map(s => live.filter(p => p.stage === s.value).length),
        o.createdAt ? fmtDate(o.createdAt) : '', o.deliveryDate ? fmtDate(o.deliveryDate) : '', closed ? '' : dueText(o.deliveryDate)?.text ?? '',
        o.targetBudget ?? '', o.goldRate?.isFixed ? 'Yes' : 'No', o.goldRate?.isFixed ? o.goldRate.fixedRate ?? '' : '', o.remarks ?? '', fmtDate(o.updatedAt || o.createdAt),
      ];
    }),
  ]);
}
function exportLines(lines: Line[]) {
  downloadCsv(`order-products-${todayInput()}.csv`, [
    ['Product', 'Vendor piece', 'Category', 'Style', 'Order', 'Customer', 'Type', 'Urgent', 'Qty', 'Gold', 'Stones (pcs)', 'Stage', 'Delivery date', 'Due'],
    ...lines.map(l => [
      lineTitle(l.p), l.p.isVendorProduct ? 'Yes' : 'No', l.lite?.category ?? '', l.lite?.style ?? '', l.order.orderId, l.order.customerName, l.order.orderType === 'customer' ? 'Customer' : 'Stock',
      l.order.isUrgent ? 'Yes' : 'No', l.p.quantity, goldText(l.p), stonePieces(l.p) || '', stageMeta(l.p.stage).label, l.order.deliveryDate ? fmtDate(l.order.deliveryDate) : '',
      isOrderClosed(l.order) ? '' : dueText(l.order.deliveryDate)?.text ?? '',
    ]),
  ]);
}

function OrdersScreen() {
  const { data, error, isLoading, mutate: reload } = useOrders();
  const { byId, byCode } = useProducts();
  const { query, setQuery } = useOrdersQuery();
  const [text, setText] = useSearchText(query.q, useCallback((v: string) => setQuery({ q: v.trim() || null }), [setQuery]));
  const q = useDeferredValue(text);
  const view = query.view;

  const orders = useMemo(() => data ?? [], [data]);
  const f = useMemo(() => ({ ...query, q }), [query, q]);
  const firstLoad = isLoading && !data;

  const totals = useMemo(() => {
    const open = orders.filter(o => !isOrderClosed(o));
    return { open: open.length, closed: orders.length - open.length, overdue: open.filter(o => dueState(o) === 'overdue').length, lines: open.reduce((n, o) => n + activeProducts(o.products).length, 0) };
  }, [orders]);

  // Orders list: grouped under due headers when it is sorted by delivery date.
  const list = useMemo(() => filterOrders(orders, f), [orders, f]);
  const groups = useMemo<OrderGroup[]>(() => (f.sort === 'due' ? groupByDue(list.rows) : list.rows.length ? [{ bucket: null, label: '', rows: list.rows }] : []), [list.rows, f.sort]);
  const flat = useMemo(() => groups.flatMap(g => g.rows), [groups]);

  // Preview panel (wide screens): the selected order next to the list.
  const wide = useMedia('(min-width: 1280px)');
  const [panelPref, setPanelPref] = useState(() => getPref('orders-preview', true));
  const preview = wide && panelPref && view === 'list';
  const [picked, setPicked] = useState<string | null>(null);
  const selected = flat.find(o => o._id === picked) ?? (preview ? flat[0] ?? null : null);

  // Products view: lines of the orders in scope (open by default), then the stage filter
  const linesAll = useMemo(() => {
    const scope = orders.filter(o => (f.status === 'all' || isOrderClosed(o) === (f.status === 'closed')));
    return flattenLines(scope, byId, byCode).filter(l => lineMatches(l, f)).sort(byUrgency);
  }, [orders, byId, byCode, f]);
  const lines = useMemo(() => (f.stage ? linesAll.filter(l => l.p.stage === f.stage) : linesAll), [linesAll, f.stage]);
  const lineGroups = useMemo(() => groupLines(lines, f.group), [lines, f.group]);
  const linesFlat = useMemo(() => lineGroups.flatMap(g => g.rows), [lineGroups]);

  // Board: open orders, plus closed ones until someone clears them from the board by hand (offBoard). The due filter narrows it to late / this week.
  const boardAll = useMemo(() => flattenLines(orders.filter(o => !isOrderClosed(o) || !o.offBoard), byId, byCode)
    .filter(l => lineMatches(l, f)).sort(byUrgency), [orders, byId, byCode, f]);
  const boardLines = useMemo(() => (!f.due ? boardAll : boardAll.filter(l => (f.due === 'week' ? isDueThisWeek(l.order) : dueState(l.order) === f.due))), [boardAll, f.due]);
  const boardOrders = useMemo(() => [...new Map(boardAll.map(l => [l.order.orderId, l.order])).values()].sort((a, b) => a.orderId.localeCompare(b.orderId)), [boardAll]);

  const openNew = useCallback(() => setQuery({ new: '1' }, { push: true }), [setQuery]);
  const clear = useCallback(() => { setText(''); setQuery(CLEAR); }, [setQuery, setText]);
  const anyDates = !!(query.of || query.ot || query.df || query.dt);
  const filtered = view === 'list' ? !!(text || query.type || query.urgent || query.due || query.status !== 'open' || anyDates)
    : view === 'lines' ? !!(text || query.type || query.urgent || query.status !== 'open' || query.stage)
    : !!(text || query.type || query.urgent || query.due || query.focus);

  const due = (d: 'overdue' | 'today' | 'week') => () => setQuery({ due: query.due === d ? null : d, status: null });
  const listPills: Pill[] = [
    { key: 'open', label: 'Open', count: list.counts.open, active: query.status === 'open' && !query.due, onClick: () => setQuery({ status: null, due: null }) },
    { key: 'overdue', label: 'Overdue', count: list.counts.overdue, alert: 'danger', active: query.due === 'overdue', onClick: due('overdue') },
    ...(query.due === 'today' || list.counts.today > 0 ? [{ key: 'today', label: 'Today', count: list.counts.today, alert: 'warn' as const, active: query.due === 'today', onClick: due('today') }] : []),
    { key: 'week', label: 'This week', count: list.counts.week, active: query.due === 'week', onClick: due('week') },
    { key: 'closed', label: 'Closed', count: list.counts.closed, active: query.status === 'closed', onClick: () => setQuery({ status: 'closed', due: null }) },
    { key: 'all', label: 'All', count: list.counts.all, active: query.status === 'all', onClick: () => setQuery({ status: 'all', due: null }) },
  ];
  const stagePills: Pill[] = [
    { key: 'all', label: 'All', count: linesAll.length, active: !query.stage, onClick: () => setQuery({ stage: null }) },
    ...STAGES.map(s => ({ key: s.value, label: s.short, dot: toneDot(s.tone), count: linesAll.filter(l => l.p.stage === s.value).length, active: query.stage === s.value, onClick: () => setQuery({ stage: query.stage === s.value ? null : s.value }) })),
  ];
  const boardPills: Pill[] = [
    { key: 'all', label: 'In production', count: boardAll.filter(l => !isOrderClosed(l.order)).length, active: !query.due, onClick: () => setQuery({ due: null }) },
    { key: 'overdue', label: 'Late', count: boardAll.filter(l => isLate(l.order)).length, alert: 'danger', active: query.due === 'overdue', onClick: due('overdue') },
    ...(query.due === 'today' || boardAll.some(l => dueState(l.order) === 'today') ? [{ key: 'today', label: 'Due today', count: boardAll.filter(l => dueState(l.order) === 'today').length, alert: 'warn' as const, active: query.due === 'today', onClick: due('today') }] : []),
    { key: 'week', label: 'This week', count: boardAll.filter(l => isDueThisWeek(l.order)).length, active: query.due === 'week', onClick: due('week') },
  ];

  const typeMenu = <FilterMenu label="Type" value={query.type || 'all'} defaultValue="all" options={TYPE_OPTIONS} onChange={v => setQuery({ type: v === 'all' ? null : v })} />;
  const urgentBtn = <ToggleButton active={query.urgent} label="Only urgent orders" onClick={() => setQuery({ urgent: query.urgent ? null : '1' })} icon={<Flame className={cn('h-3.5 w-3.5', query.urgent ? 'text-danger' : 'text-ink-3')} />}>Urgent</ToggleButton>;
  const clearBtn = filtered && <IconButton label="Clear filters" onClick={clear}><X className="h-4 w-4" /></IconButton>;
  const search = (placeholder: string) => <SearchBox className="w-full sm:w-48" value={text} onChange={setText} placeholder={placeholder} />;

  return (
    <Page title="Orders" width={view === 'board' ? 'full' : 'wide'}
      subtitle={firstLoad ? 'Loading…' : `${totals.open} open${totals.overdue ? ` · ${totals.overdue} overdue` : ''} · ${totals.closed} closed`}
      actions={<>
        {view !== 'board' && (
          <Button icon={<Download className="h-4 w-4" />} disabled={view === 'list' ? !flat.length : !lines.length}
            title="Download what is listed below as a spreadsheet (CSV)" onClick={() => (view === 'list' ? exportOrders(flat) : exportLines(linesFlat))}>
            <span className="hidden sm:inline">Export</span>
          </Button>
        )}
        <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openNew}>New order</Button>
      </>}
      tabs={<Tabs<View> value={view} onChange={v => setQuery({ view: v, stage: null, o: null, ...(v === 'lines' ? { due: null } : v === 'board' ? { status: null } : {}) }, { push: true })} tabs={[
        { value: 'list', label: 'Orders', icon: <List />, count: firstLoad ? undefined : totals.open },
        { value: 'lines', label: 'Products', icon: <Shapes />, count: firstLoad ? undefined : totals.lines },
        { value: 'board', label: 'Board', icon: <KanbanSquare /> },
      ]} />}>

      {error && !data && <ErrorNote className="mb-3" onRetry={() => void reload()}>Could not load the orders. Check the connection and try again.</ErrorNote>}

      {view === 'list' && (
        <>
          <Toolbar>
            {search('Order, customer or phone')}
            <ToolbarRow>
            <PillTabs label="Show" items={listPills} />
            <ToolbarSide>
              {clearBtn}
              {urgentBtn}
              {typeMenu}
              <DatesFilter query={query} setQuery={setQuery} />
              <FilterMenu<SortKey> label="Sort" value={query.sort} options={SORT_OPTIONS} onChange={v => setQuery({ sort: v })} icon={<ArrowUpDown className="h-3.5 w-3.5 text-ink-3" />} defaultValue="due" alwaysShowValue />
              {wide && (
                <IconButton label={panelPref ? 'Hide the preview panel' : 'Show the preview panel'} variant="secondary" aria-pressed={panelPref} className={cn(panelPref && 'bg-sunken')}
                  onClick={() => { setPanelPref(!panelPref); setPref('orders-preview', !panelPref); }}><PanelRight className="h-4 w-4" /></IconButton>
              )}
            </ToolbarSide>
            </ToolbarRow>
          </Toolbar>
          {firstLoad ? <ListSkeleton /> : (
            <div className={cn(preview && 'grid grid-cols-[minmax(0,1fr)_380px] items-start gap-4')}>
              <div className="min-w-0">
                <OrdersList groups={groups} total={orders.length} onClear={clear} onNew={openNew} selectedId={selected?._id ?? null} onSelect={setPicked} preview={preview} />
                {flat.length > 0 && (
                  <p className="mt-2.5 flex items-center gap-3 text-xs text-ink-3">
                    <span>{plural(flat.length, 'order')} listed{flat.length !== orders.length ? ` of ${orders.length}` : ''}</span>
                    <span className="ml-auto hidden items-center gap-1 lg:flex"><Kbd>j</Kbd><Kbd>k</Kbd> move<span className="mx-1">·</span><Kbd>↵</Kbd> open<span className="mx-1">·</span><Kbd>u</Kbd> urgent</span>
                  </p>
                )}
              </div>
              {preview && <OrderPreview order={selected} className="sticky top-[105px] max-h-[calc(100dvh-121px)]" />}
            </div>
          )}
        </>
      )}

      {view === 'lines' && (
        <>
          <Toolbar>
            {search('Design, order or customer')}
            <ToolbarRow>
            <PillTabs label="Stage" items={stagePills} />
            <ToolbarSide>
              {clearBtn}
              {urgentBtn}
              {typeMenu}
              <FilterMenu<StatusFilter> label="Orders" value={query.status} options={STATUS_OPTIONS} onChange={v => setQuery({ status: v })} defaultValue="open" />
              <FilterMenu<GroupKey> label="Group" value={query.group} options={GROUP_OPTIONS} onChange={v => setQuery({ group: v })} defaultValue="due" alwaysShowValue />
            </ToolbarSide>
            </ToolbarRow>
          </Toolbar>
          {firstLoad ? <ListSkeleton /> : <LinesView groups={lineGroups} total={totals.lines} onClear={clear} />}
          {!firstLoad && lines.length > 0 && <p className="mt-2.5 text-xs text-ink-3">{plural(lines.length, 'product')} · {plural(lines.reduce((n, l) => n + (l.p.quantity || 1), 0), 'piece')} listed</p>}
        </>
      )}

      {view === 'board' && (
        <>
          <Toolbar>
            {search('Design, order or customer')}
            <ToolbarRow>
            <PillTabs label="Show" items={boardPills} />
            <ToolbarSide>
              {clearBtn}
              {urgentBtn}
              {typeMenu}
              <FilterMenu label="Highlight" value={boardOrders.some(o => o.orderId === query.focus) ? query.focus : ''} defaultValue="" icon={<Crosshair className="h-3.5 w-3.5 text-ink-3" />}
                options={[{ value: '', label: 'No order' }, ...boardOrders.map(o => ({ value: o.orderId, label: `${o.orderId} · ${o.customerName}` }))]} onChange={v => setQuery({ o: v || null })} />
            </ToolbarSide>
            </ToolbarRow>
          </Toolbar>
          <Board lines={boardLines} loading={firstLoad} focus={query.focus} onFocus={id => setQuery({ o: id })} />
        </>
      )}

      <NewOrderDrawer open={query.isNew} onClose={() => setQuery({ new: null })} />
    </Page>
  );
}

function ListSkeleton() {
  return <Card pad={false} className="overflow-hidden">{Array.from({ length: 8 }, (_, i) => <div key={i} className="flex h-12 items-center gap-3 border-b px-3 last:border-b-0"><Skeleton className="size-8" /><Skeleton className="h-3 w-24" /><Skeleton className="h-3 w-40" /><Skeleton className="ml-auto h-3 w-20" /></div>)}</Card>;
}

export default function OrdersPage() {
  return <Suspense fallback={null}><OrdersScreen /></Suspense>;
}
