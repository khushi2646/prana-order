'use client';
import { Suspense, useCallback, useDeferredValue, useMemo } from 'react';
import { Download, Flame, KanbanSquare, List, Plus, Shapes } from 'lucide-react';
import { useOrders, useProducts } from '@/lib/client';
import {
  STAGES, activeProducts, downloadCsv, dueState, fmtDate, isOrderClosed, orderProgress, plural, stageMeta, todayInput, type Order,
} from '@/lib/domain';
import { Button, Chip, ErrorNote, Page, Segmented, Select, Skeleton, Tabs } from '@/components/ui';
import { dueText } from '@/components/domain';
import NewOrderDrawer from '@/components/orders/NewOrderDrawer';
import { Board } from '@/components/orders-list/Board';
import { LinesView } from '@/components/orders-list/LinesView';
import { OrdersList } from '@/components/orders-list/OrdersList';
import { DatesFilter, SearchBox, Toolbar, goldText, useSearchText } from '@/components/orders-list/parts';
import {
  byUrgency, filterOrders, flattenLines, lineMatches, lineTitle, useOrdersQuery,
  type Line, type QueryPatch, type SortKey, type StatusFilter, type TypeFilter, type View,
} from '@/components/orders-list/query';

const TYPE_OPTIONS: { value: TypeFilter | 'all'; label: string }[] = [{ value: 'all', label: 'All' }, { value: 'customer', label: 'Customer' }, { value: 'stock', label: 'Stock' }];
const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'due', label: 'Delivery date' }, { value: 'new', label: 'Newest first' }, { value: 'updated', label: 'Recently updated' }, { value: 'customer', label: 'Customer A–Z' },
];
const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [{ value: 'open', label: 'Open orders' }, { value: 'closed', label: 'Closed orders' }, { value: 'all', label: 'All orders' }];
const CLEAR: QueryPatch = { q: null, type: null, status: null, urgent: null, due: null, of: null, ot: null, df: null, dt: null, stage: null };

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
    ['Product', 'Vendor piece', 'Category', 'Style', 'Order', 'Customer', 'Type', 'Urgent', 'Qty', 'Gold', 'Stage', 'Delivery date', 'Due'],
    ...lines.map(l => [
      lineTitle(l.p), l.p.isVendorProduct ? 'Yes' : 'No', l.lite?.category ?? '', l.lite?.style ?? '', l.order.orderId, l.order.customerName, l.order.orderType === 'customer' ? 'Customer' : 'Stock',
      l.order.isUrgent ? 'Yes' : 'No', l.p.quantity, goldText(l.p), stageMeta(l.p.stage).label, l.order.deliveryDate ? fmtDate(l.order.deliveryDate) : '',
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

  // Orders list
  const list = useMemo(() => filterOrders(orders, f), [orders, f]);

  // Lines view: lines of the orders in scope (open by default), then stage filter
  const linesAll = useMemo(() => {
    const scope = orders.filter(o => (f.status === 'all' || isOrderClosed(o) === (f.status === 'closed')));
    return flattenLines(scope, byId, byCode).filter(l => lineMatches(l, f)).sort(byUrgency);
  }, [orders, byId, byCode, f]);
  const lines = useMemo(() => (f.stage ? linesAll.filter(l => l.p.stage === f.stage) : linesAll), [linesAll, f.stage]);

  // Board: open orders only — a closed order leaves the board entirely
  const boardLines = useMemo(() => flattenLines(orders.filter(o => !isOrderClosed(o)), byId, byCode)
    .filter(l => lineMatches(l, f)).sort(byUrgency), [orders, byId, byCode, f]);

  const openNew = useCallback(() => setQuery({ new: '1' }, { push: true }), [setQuery]);
  const clear = useCallback(() => { setText(''); setQuery(CLEAR); }, [setQuery, setText]);
  const anyDates = !!(query.of || query.ot || query.df || query.dt);
  const filtered = !!(text || query.type || query.urgent || query.due || query.status !== 'open' || query.stage || (view === 'list' && anyDates));

  const typeSeg = <Segmented value={query.type || 'all'} onChange={v => setQuery({ type: v === 'all' ? null : v })} options={TYPE_OPTIONS} />;
  const clearBtn = filtered && <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button>;
  const urgentChip = (count?: number) => <Chip active={query.urgent} onClick={() => setQuery({ urgent: query.urgent ? null : '1' })} count={count}><Flame className="h-3.5 w-3.5" />Urgent</Chip>;

  return (
    <Page title="Orders" width={view === 'board' ? 'full' : 'wide'}
      subtitle={firstLoad ? 'Loading…' : `${totals.open} open${totals.overdue ? ` · ${totals.overdue} overdue` : ''} · ${totals.closed} closed`}
      actions={<>
        {view !== 'board' && (
          <Button icon={<Download className="h-4 w-4" />} disabled={view === 'list' ? !list.rows.length : !lines.length}
            title="Download what is listed below as a spreadsheet (CSV)" onClick={() => (view === 'list' ? exportOrders(list.rows) : exportLines(lines))}>
            <span className="hidden sm:inline">Export</span>
          </Button>
        )}
        <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openNew}>New order</Button>
      </>}
      tabs={<Tabs<View> value={view} onChange={v => setQuery({ view: v, stage: null }, { push: true })} tabs={[
        { value: 'list', label: 'Orders', icon: <List />, count: firstLoad ? undefined : totals.open },
        { value: 'lines', label: 'Products', icon: <Shapes />, count: firstLoad ? undefined : totals.lines },
        { value: 'board', label: 'Board', icon: <KanbanSquare /> },
      ]} />}>

      {error && !data && <ErrorNote className="mb-3" onRetry={() => void reload()}>Could not load the orders. Check the connection and try again.</ErrorNote>}

      {view === 'list' && (
        <>
          <Toolbar>
            <SearchBox className="w-full sm:w-72" value={text} onChange={setText} placeholder="Order number, customer or phone" />
            {typeSeg}
            <DatesFilter query={query} setQuery={setQuery} />
            <Select className="min-w-[10rem] flex-1 sm:ml-auto sm:w-44 sm:flex-none" aria-label="Sort by" value={query.sort} onChange={e => setQuery({ sort: e.target.value })} options={SORT_OPTIONS} />
          </Toolbar>
          <div className="-mx-4 mb-3 mt-2.5 flex items-center gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
            <Chip active={query.status === 'open' && !query.due} count={list.counts.open} onClick={() => setQuery({ status: null, due: null })}>Open</Chip>
            <Chip active={query.due === 'overdue'} count={list.counts.overdue} onClick={() => setQuery({ due: query.due === 'overdue' ? null : 'overdue', status: null })}>Overdue</Chip>
            {(query.due === 'today' || list.counts.today > 0) && <Chip active={query.due === 'today'} count={list.counts.today} onClick={() => setQuery({ due: query.due === 'today' ? null : 'today', status: null })}>Due today</Chip>}
            <Chip active={query.due === 'week'} count={list.counts.week} onClick={() => setQuery({ due: query.due === 'week' ? null : 'week', status: null })}>Due this week</Chip>
            {urgentChip(list.counts.urgent)}
            <span className="mx-1 h-4 w-px shrink-0 bg-line-strong" />
            <Chip active={query.status === 'closed'} count={list.counts.closed} onClick={() => setQuery({ status: 'closed', due: null })}>Closed</Chip>
            <Chip active={query.status === 'all'} count={list.counts.all} onClick={() => setQuery({ status: 'all', due: null })}>All</Chip>
            {clearBtn}
          </div>
          {firstLoad ? <ListSkeleton /> : <OrdersList rows={list.rows} total={orders.length} onClear={clear} onNew={openNew} />}
          {!firstLoad && list.rows.length > 0 && <p className="mt-2.5 text-xs text-ink-3">{plural(list.rows.length, 'order')} listed{list.rows.length !== orders.length ? ` of ${orders.length}` : ''}</p>}
        </>
      )}

      {view === 'lines' && (
        <>
          <Toolbar>
            <SearchBox className="w-full sm:w-72" value={text} onChange={setText} placeholder="Design number, order or customer" />
            {typeSeg}
            <Select className="min-w-[10rem] flex-1 sm:ml-auto sm:w-40 sm:flex-none" aria-label="Orders to include" value={query.status} onChange={e => setQuery({ status: e.target.value })} options={STATUS_OPTIONS} />
          </Toolbar>
          <div className="-mx-4 mb-3 mt-2.5 flex items-center gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
            <Chip active={!query.stage} count={linesAll.length} onClick={() => setQuery({ stage: null })}>All stages</Chip>
            {STAGES.map(s => <Chip key={s.value} active={query.stage === s.value} count={linesAll.filter(l => l.p.stage === s.value).length} onClick={() => setQuery({ stage: query.stage === s.value ? null : s.value })}>{s.label}</Chip>)}
            <span className="mx-1 h-4 w-px shrink-0 bg-line-strong" />
            {urgentChip()}
            {clearBtn}
          </div>
          {firstLoad ? <ListSkeleton /> : <LinesView lines={lines} total={totals.lines} onClear={clear} />}
          {!firstLoad && lines.length > 0 && <p className="mt-2.5 text-xs text-ink-3">{plural(lines.length, 'product')} listed</p>}
        </>
      )}

      {view === 'board' && (
        <>
          <Toolbar className="mb-3">
            <SearchBox className="w-full sm:w-72" value={text} onChange={setText} placeholder="Design number, order or customer" />
            {typeSeg}
            {urgentChip()}
            {(text || query.type || query.urgent) && <Button variant="ghost" size="sm" onClick={() => { setText(''); setQuery({ q: null, type: null, urgent: null }); }}>Clear filters</Button>}
            <span className="ml-auto hidden text-xs text-ink-3 lg:block">{firstLoad ? '' : `${plural(boardLines.length, 'product')} in open orders · drag a card or tap its stage to move it`}</span>
          </Toolbar>
          <Board lines={boardLines} loading={firstLoad} />
        </>
      )}

      <NewOrderDrawer open={query.isNew} onClose={() => setQuery({ new: null })} />
    </Page>
  );
}

function ListSkeleton() {
  return <div className="card space-y-px overflow-hidden">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-14 rounded-none" />)}</div>;
}

export default function OrdersPage() {
  return <Suspense fallback={null}><OrdersScreen /></Suspense>;
}
