'use client';
// View state for the orders screens. Everything lives in the URL query so views are shareable and Back works.
import { useCallback, useEffect, useMemo } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  STAGES, activeProducts, daysFromToday, dueState, isOrderClosed, toDateInput,
  type Order, type OrderProduct, type ProductLite, type Stage,
} from '@/lib/domain';

export type View = 'list' | 'lines' | 'board';
export type StatusFilter = 'open' | 'closed' | 'all';
export type DueFilter = '' | 'overdue' | 'today' | 'week';
export type SortKey = 'due' | 'new' | 'updated' | 'customer';
export type TypeFilter = '' | 'stock' | 'customer';
/** How the Products view is grouped. */
export type GroupKey = 'due' | 'stage' | 'order' | 'none';

export interface OrdersQuery {
  view: View; q: string; type: TypeFilter; status: StatusFilter; urgent: boolean; due: DueFilter;
  /** order-date range (from / to) and delivery-date range (from / to), yyyy-mm-dd */
  of: string; ot: string; df: string; dt: string;
  sort: SortKey; stage: Stage | ''; isNew: boolean;
  /** Board: order number whose cards stay lit while the rest are dimmed. */
  focus: string;
  group: GroupKey;
}

const oneOf = <T extends string>(v: string | null, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const isDate = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');

export function parseQuery(sp: URLSearchParams): OrdersQuery {
  return {
    view: oneOf(sp.get('view'), ['list', 'lines', 'board'] as const, 'list'),
    q: sp.get('q') ?? '',
    type: oneOf(sp.get('type'), ['', 'stock', 'customer'] as const, ''),
    status: oneOf(sp.get('status'), ['open', 'closed', 'all'] as const, 'open'),
    urgent: sp.get('urgent') === '1',
    due: oneOf(sp.get('due'), ['', 'overdue', 'today', 'week'] as const, ''),
    of: isDate(sp.get('of')), ot: isDate(sp.get('ot')), df: isDate(sp.get('df')), dt: isDate(sp.get('dt')),
    sort: oneOf(sp.get('sort'), ['due', 'new', 'updated', 'customer'] as const, 'due'),
    stage: oneOf(sp.get('stage'), ['', ...STAGES.map(s => s.value)] as const, ''),
    isNew: sp.get('new') === '1',
    focus: sp.get('o') ?? '',
    group: oneOf(sp.get('group'), ['due', 'stage', 'order', 'none'] as const, 'due'),
  };
}

/** Values that are left out of the URL because they are the default. */
const DEFAULTS: Record<string, string> = { view: 'list', status: 'open', sort: 'due', group: 'due' };
export type QueryPatch = Partial<Record<'view' | 'q' | 'type' | 'status' | 'urgent' | 'due' | 'of' | 'ot' | 'df' | 'dt' | 'sort' | 'stage' | 'new' | 'o' | 'group', string | null>>;

let pending: { from: string; to: string } | null = null;

export function useOrdersQuery() {
  const sp = useSearchParams();
  const pathname = usePathname();
  const query = useMemo(() => parseQuery(new URLSearchParams(sp.toString())), [sp]);
  useEffect(() => { pending = null; }, [sp]); // the URL has caught up (or the user went Back)
  /** Merge a patch into the URL. Filters replace the history entry; pass `push` for a change Back should undo (tabs). */
  const setQuery = useCallback((patch: QueryPatch, opts?: { push?: boolean }) => {
    // The address bar updates a moment after router.replace, so two quick changes build on the last one we asked for.
    const here = window.location.search.replace(/^\?/, '');
    const base = pending && pending.from === here ? pending.to : here;
    const next = new URLSearchParams(base);
    for (const [k, v] of Object.entries(patch)) { if (!v || DEFAULTS[k] === v) next.delete(k); else next.set(k, v); }
    const s = next.toString();
    if (s === base) return;
    pending = { from: here, to: s };
    const url = s ? `${pathname}?${s}` : pathname;
    // The History API is wired into the Next router (useSearchParams follows it), and unlike router.replace it does not
    // ask the server for anything, so a filter click shows at once.
    if (opts?.push) window.history.pushState(null, '', url); else window.history.replaceState(null, '', url);
  }, [pathname]);
  return { query, setQuery };
}

// ── Filtering ─────────────────────────────────────────────────────────────────

const digits = (s?: string) => (s || '').replace(/\D/g, '');
export const lineTitle = (p: OrderProduct) => (p.isVendorProduct ? p.vendorDesignCode || 'Vendor piece' : p.productCode);

function matchesSearch(o: Order, raw: string): boolean {
  const q = raw.trim().toLowerCase();
  if (!q) return true;
  if (o.orderId.toLowerCase().includes(q) || o.customerName.toLowerCase().includes(q)) return true;
  const qd = digits(q);
  if (qd.length >= 3 && qd.length === q.replace(/[\s+()-]/g, '').length && digits(o.phoneNumber).includes(qd)) return true;
  return (o.phoneNumber ?? '').toLowerCase().includes(q);
}
const lineMatchesSearch = (p: OrderProduct, raw: string) => {
  const q = raw.trim().toLowerCase();
  return !!q && [p.productCode, p.vendorDesignCode, p.vendorDescription].some(v => (v || '').toLowerCase().includes(q));
};

/** Search, type and date ranges — everything except the quick chips (status / due / urgent). */
export function matchesBase(o: Order, f: Pick<OrdersQuery, 'q' | 'type' | 'of' | 'ot' | 'df' | 'dt'>, opts?: { searchLines?: boolean }): boolean {
  if (f.type && o.orderType !== f.type) return false;
  if (f.of || f.ot) { const d = toDateInput(o.createdAt); if (!d || (f.of && d < f.of) || (f.ot && d > f.ot)) return false; }
  if (f.df || f.dt) { const d = toDateInput(o.deliveryDate); if (!d || (f.df && d < f.df) || (f.dt && d > f.dt)) return false; }
  if (!matchesSearch(o, f.q) && !(opts?.searchLines && o.products.some(p => lineMatchesSearch(p, f.q)))) return false;
  return true;
}

export const isDueThisWeek = (o: Order) => { if (isOrderClosed(o)) return false; const n = daysFromToday(o.deliveryDate); return n != null && n >= 0 && n <= 7; };
const matchesDue = (o: Order, due: DueFilter) => !due || (due === 'week' ? isDueThisWeek(o) : dueState(o) === due);
const matchesStatus = (o: Order, s: StatusFilter) => s === 'all' || isOrderClosed(o) === (s === 'closed');

export interface ChipCounts { open: number; overdue: number; today: number; week: number; urgent: number; closed: number; all: number }

export function filterOrders(orders: Order[], f: OrdersQuery): { rows: Order[]; counts: ChipCounts } {
  const base = orders.filter(o => matchesBase(o, f, { searchLines: true }));
  const open = base.filter(o => !isOrderClosed(o));
  const counts: ChipCounts = {
    open: open.length, closed: base.length - open.length, all: base.length,
    overdue: open.filter(o => dueState(o) === 'overdue').length,
    today: open.filter(o => dueState(o) === 'today').length,
    week: open.filter(isDueThisWeek).length,
    urgent: base.filter(o => matchesStatus(o, f.status) && o.isUrgent).length,
  };
  const rows = base.filter(o => matchesStatus(o, f.status) && matchesDue(o, f.due) && (!f.urgent || o.isUrgent));
  return { rows: sortOrders(rows, f.sort), counts };
}

const dueRank = (o: Order) => daysFromToday(o.deliveryDate) ?? 99999;
export function sortOrders(rows: Order[], sort: SortKey): Order[] {
  const out = [...rows];
  const newest = (a: Order, b: Order) => (b.createdAt || '').localeCompare(a.createdAt || '');
  if (sort === 'new') out.sort(newest);
  else if (sort === 'updated') out.sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
  else if (sort === 'customer') out.sort((a, b) => a.customerName.localeCompare(b.customerName, undefined, { sensitivity: 'base' }) || newest(a, b));
  else out.sort((a, b) => dueRank(a) - dueRank(b) || newest(a, b));
  return out;
}

// ── Order lines (one row per product on an order) ─────────────────────────────

export interface Line { order: Order; index: number; p: OrderProduct; lite?: ProductLite; image?: string | null; key: string }

/** Every non-cancelled line of the given orders, joined to the catalogue in the browser (no request per product). */
export function flattenLines(orders: Order[], byId: Map<string, ProductLite>, byCode: Map<string, ProductLite>): Line[] {
  const out: Line[] = [];
  for (const order of orders) {
    order.products.forEach((p, index) => {
      if (p.isCancelled) return;
      const lite = (p.productRef && byId.get(String(p.productRef))) || (!p.isVendorProduct ? byCode.get(p.productCode) : undefined) || undefined;
      out.push({ order, index, p, lite, image: p.isVendorProduct ? p.vendorReferenceImageUrl : lite?.cadImageUrl, key: `${order._id}:${index}` });
    });
  }
  return out;
}

export function lineMatches(l: Line, f: Pick<OrdersQuery, 'q' | 'type' | 'urgent'>): boolean {
  if (f.type && l.order.orderType !== f.type) return false;
  if (f.urgent && !l.order.isUrgent) return false;
  if (!f.q.trim()) return true;
  return matchesSearch(l.order, f.q) || lineMatchesSearch(l.p, f.q) || (l.lite?.designNumber ?? '').toLowerCase().includes(f.q.trim().toLowerCase());
}

/** Board / lines order: most pressing delivery first, urgent ahead of the rest on the same day, closed orders last. */
export const byUrgency = (a: Line, b: Line) => Number(isOrderClosed(a.order)) - Number(isOrderClosed(b.order)) || dueRank(a.order) - dueRank(b.order) || Number(b.order.isUrgent) - Number(a.order.isUrgent) || a.order.orderId.localeCompare(b.order.orderId) || a.index - b.index;

export const stageCounts = (products: OrderProduct[]) => STAGES.map(s => ({ ...s, count: activeProducts(products).filter(p => p.stage === s.value).length }));

// ── Due buckets (list grouping) ───────────────────────────────────────────────

export type Bucket = 'overdue' | 'today' | 'week' | 'later' | 'none' | 'closed';
export const BUCKETS: { key: Bucket; label: string }[] = [
  { key: 'overdue', label: 'Overdue' }, { key: 'today', label: 'Due today' }, { key: 'week', label: 'This week' },
  { key: 'later', label: 'Later' }, { key: 'none', label: 'No delivery date' }, { key: 'closed', label: 'Closed' },
];
export function bucketOf(o: Order): Bucket {
  if (isOrderClosed(o)) return 'closed';
  const n = daysFromToday(o.deliveryDate);
  return n == null ? 'none' : n < 0 ? 'overdue' : n === 0 ? 'today' : n <= 7 ? 'week' : 'later';
}
export interface OrderGroup { bucket: Bucket | null; label: string; rows: Order[] }
/** Rows under due-bucket headers, most pressing bucket first. The order inside a bucket is kept. */
export function groupByDue(rows: Order[]): OrderGroup[] {
  return BUCKETS.map(b => ({ bucket: b.key, label: b.label, rows: rows.filter(o => bucketOf(o) === b.key) })).filter(g => g.rows.length > 0);
}

/** Stones a line needs, from what was entered on the order. */
export function stonePieces(p: OrderProduct): number {
  return (p.stoneLines ?? []).reduce((n, l) => n + (l.totalPieces ?? (l.piecesPerUnit ?? 0) * (p.quantity || 1)), 0);
}
export const nextStage = (s: Stage) => { const i = STAGES.findIndex(x => x.value === s); return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : null; };
export const lineSub = (l: Line) => (l.p.isVendorProduct ? l.p.vendorDescription || 'Vendor piece' : [l.lite?.category, l.lite?.style].filter(Boolean).join(' · '));
export const isLate = (o: Order) => dueState(o) === 'overdue';

export interface LineGroup { key: string; label: string; bucket?: Bucket; stage?: Stage; rows: Line[] }
/** Lines under headers: by due bucket, by stage, by order, or as one flat list. The order inside a group is kept. */
export function groupLines(lines: Line[], by: GroupKey): LineGroup[] {
  if (!lines.length) return [];
  if (by === 'due') return BUCKETS.map(b => ({ key: b.key, label: b.label, bucket: b.key, rows: lines.filter(l => bucketOf(l.order) === b.key) })).filter(g => g.rows.length > 0);
  if (by === 'stage') return STAGES.map(s => ({ key: s.value, label: s.label, stage: s.value, rows: lines.filter(l => l.p.stage === s.value) })).filter(g => g.rows.length > 0);
  if (by === 'order') {
    const map = new Map<string, LineGroup>();
    for (const l of lines) { const g = map.get(l.order._id) ?? { key: l.order._id, label: `${l.order.orderId} · ${l.order.customerName}`, rows: [] }; g.rows.push(l); map.set(l.order._id, g); }
    return [...map.values()];
  }
  return [{ key: 'all', label: '', rows: lines }];
}
