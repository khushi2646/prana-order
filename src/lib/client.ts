'use client';
// Browser data layer. Every screen reads through these hooks, so data is fetched once, shared between
// screens, shown instantly from cache (including after a reload) and refreshed quietly in the background.
import useSWR, { mutate as swrGlobalMutate, type SWRConfiguration, type ScopedMutator } from 'swr';
import { useMemo } from 'react';
import type { GaugeEntry, LedgerData, Order, Product, ProductLite, StockGroup, Customer } from '@/lib/domain';
import { buildStock, customersFrom } from '@/lib/domain';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

/** fetch wrapper: JSON in/out, readable errors, and a bounce to the login page if the session has ended. */
export async function api<T = unknown>(url: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? 'GET',
    headers: init?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: init?.signal,
  });
  if (res.status === 401 && typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError((data as { message?: string } | null)?.message || `Request failed (${res.status})`, res.status);
  return data as T;
}
export const fetcher = <T,>(url: string) => api<T>(url);

// The app uses its own (persisted) SWR cache, so cache writes must go through the mutate bound to that cache.
// <Providers> registers it at startup; every helper below uses it.
let bound: ScopedMutator | null = null;
export function bindMutate(m: ScopedMutator) { bound = m; }
const globalMutate: ScopedMutator = ((...args: Parameters<ScopedMutator>) => (bound ?? swrGlobalMutate)(...args)) as ScopedMutator;

// ── Cache keys ────────────────────────────────────────────────────────────────

export const keys = {
  orders: '/api/orders',
  order: (id: string) => `/api/orders/${id}`,
  products: '/api/products/index',
  product: (id: string) => `/api/products/${id}`,
  gauge: '/api/gauge',
  ledger: '/api/ledger',
  categoryStyles: '/api/settings/category-styles',
  shapes: '/api/settings/shapes',
};

/** Keys kept in localStorage so the app paints with data immediately on the next visit. */
const PERSISTED = new Set<string>([keys.orders, keys.products, keys.gauge, keys.ledger, keys.categoryStyles, keys.shapes]);
const STORE = 'prana-cache-v1';
let cleared = false;

export function persistentCache(): Map<string, unknown> {
  const map = new Map<string, unknown>();
  if (typeof window === 'undefined') return map;
  try { for (const [k, v] of JSON.parse(localStorage.getItem(STORE) || '[]') as [string, unknown][]) map.set(k, v); } catch { /* ignore a corrupt cache */ }
  const save = () => {
    if (cleared) return;
    try {
      const out: [string, unknown][] = [];
      for (const k of PERSISTED) { const v = map.get(k) as { data?: unknown } | undefined; if (v?.data !== undefined) out.push([k, { data: v.data }]); }
      const json = JSON.stringify(out);
      if (json.length < 3_500_000) localStorage.setItem(STORE, json); else localStorage.removeItem(STORE);
    } catch { /* storage full or blocked */ }
  };
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
  return map;
}
/** Forget everything saved on this device (stays cleared until the page reloads). */
export function clearPersistentCache() { cleared = true; try { localStorage.removeItem(STORE); } catch { /* ignore */ } }

export const swrDefaults: SWRConfiguration = {
  fetcher, keepPreviousData: true, revalidateOnFocus: true, revalidateIfStale: true, dedupingInterval: 3000,
  focusThrottleInterval: 15_000, errorRetryCount: 2, shouldRetryOnError: (e: unknown) => !(e instanceof ApiError && e.status < 500),
};

// ── Hooks ─────────────────────────────────────────────────────────────────────

export function useOrders() { return useSWR<Order[]>(keys.orders); }

/** One order. Shows the copy from the orders list instantly while the fresh one loads. */
export function useOrder(id?: string | null) {
  const { data: list } = useSWR<Order[]>(keys.orders, { revalidateOnMount: false, revalidateOnFocus: false });
  const res = useSWR<Order>(id ? keys.order(id) : null);
  const fallback = useMemo(() => (id ? list?.find(o => o._id === id) : undefined), [list, id]);
  return { ...res, data: res.data ?? fallback, isLoading: res.isLoading && !fallback };
}

/** Every product as a light row. Use for lists, search, pickers and looking up images by id or code. */
export function useProducts() {
  const res = useSWR<ProductLite[]>(keys.products);
  const byId = useMemo(() => new Map((res.data ?? []).map(p => [p._id, p])), [res.data]);
  const byCode = useMemo(() => new Map((res.data ?? []).map(p => [p.designNumber, p])), [res.data]);
  return { ...res, byId, byCode };
}

/** One full product (stone lines, versions, history). */
export function useProduct(id?: string | null) { return useSWR<Product>(id ? keys.product(id) : null); }

/** Full products for several ids in a single request. */
export function useProductsFull(ids: (string | null | undefined)[]) {
  const list = useMemo(() => [...new Set(ids.filter(Boolean) as string[])].sort(), [ids]);
  const res = useSWR<Product[]>(list.length ? ['/api/products/batch', list.join(',')] : null,
    () => api<Product[]>('/api/products/batch', { method: 'POST', body: { ids: list } }));
  const byId = useMemo(() => new Map((res.data ?? []).map(p => [p._id, p])), [res.data]);
  return { ...res, byId };
}

export function useGauge() { return useSWR<GaugeEntry[]>(keys.gauge, { revalidateOnFocus: false, dedupingInterval: 60_000 }); }

export function useLedger() {
  const res = useSWR<LedgerData>(keys.ledger);
  const stock = useMemo(() => buildStock(res.data?.entries), [res.data]);
  const stockList = useMemo<StockGroup[]>(() => [...stock.values()].sort((a, b) => a.shape.localeCompare(b.shape) || (parseFloat(a.size) - parseFloat(b.size)) || a.size.localeCompare(b.size)), [stock]);
  return { ...res, stock, stockList };
}

export function useCategoryStyles() {
  const res = useSWR<{ styles: Record<string, string[]> }>(keys.categoryStyles, { revalidateOnFocus: false, dedupingInterval: 60_000 });
  return { ...res, styles: res.data?.styles ?? {} };
}
export function useCustomShapes() {
  const res = useSWR<{ shapes: string[] }>(keys.shapes, { revalidateOnFocus: false, dedupingInterval: 60_000 });
  return { ...res, shapes: res.data?.shapes ?? [] };
}

/** Past customers (name + phone) derived from orders — for auto-fill. */
export function useCustomers(): Customer[] {
  const { data } = useOrders();
  return useMemo(() => customersFrom(data), [data]);
}

// ── Prefetch & refresh ────────────────────────────────────────────────────────

/**
 * Warm the cache, e.g. onMouseEnter of a link, so the next screen opens instantly.
 * Fetches straight into the cache (not SWR `preload`, whose parked result could be replayed later as a stale answer).
 */
const warmed = new Map<string, number>();
export function prefetch(url: string) {
  const now = Date.now();
  if (now - (warmed.get(url) ?? 0) < 5000) return;
  warmed.set(url, now);
  api(url).then(data => globalMutate(url, data, { revalidate: false })).catch(() => { warmed.delete(url); });
}
export const prefetchOrder = (id: string) => prefetch(keys.order(id));
export const prefetchProduct = (id: string) => prefetch(keys.product(id));

/** Re-fetch one or more cache keys after a change. */
export function refresh(...urls: string[]) { return Promise.all(urls.map(u => globalMutate(u))); }

/** Put a server response straight into the cache (no extra round trip), and refresh lists that include it. */
export function setOrder(order: Order) {
  void globalMutate(keys.order(order._id), order, { revalidate: false });
  void globalMutate<Order[]>(keys.orders, list => {
    if (!list) return list;
    return list.some(o => o._id === order._id) ? list.map(o => (o._id === order._id ? order : o)) : [order, ...list];
  }, { revalidate: false });
}
export function dropOrder(id: string) {
  void globalMutate<Order[]>(keys.orders, list => list?.filter(o => o._id !== id), { revalidate: false });
  void globalMutate(keys.order(id), undefined, { revalidate: false });
}
export function setProduct(product: Product) {
  void globalMutate(keys.product(product._id), product, { revalidate: false });
  void globalMutate(keys.products);
}
export function dropProduct(id: string) {
  void globalMutate<ProductLite[]>(keys.products, list => list?.filter(p => p._id !== id), { revalidate: false });
}
/** Optimistically patch one row of the product index (e.g. status), then confirm with the server. */
export function patchProductLite(id: string, patch: Partial<ProductLite>) {
  void globalMutate<ProductLite[]>(keys.products, list => list?.map(p => (p._id === id ? { ...p, ...patch } : p)), { revalidate: false });
}

export { globalMutate as mutate };

// ── Small persisted preferences (last-used values for auto-fill) ──────────────

export function getPref<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try { const v = localStorage.getItem(`prana-pref:${key}`); return v == null ? fallback : (JSON.parse(v) as T); } catch { return fallback; }
}
export function setPref<T>(key: string, value: T) { try { localStorage.setItem(`prana-pref:${key}`, JSON.stringify(value)); } catch { /* ignore */ } }

/** Upload an image file to the shared Cloudinary preset and return its URL. */
export async function uploadImage(file: File): Promise<string> {
  const { CLOUDINARY_PRESET, CLOUDINARY_UPLOAD_URL } = await import('@/lib/domain');
  const fd = new FormData(); fd.append('file', file); fd.append('upload_preset', CLOUDINARY_PRESET);
  const res = await fetch(CLOUDINARY_UPLOAD_URL, { method: 'POST', body: fd });
  if (!res.ok) throw new Error('Upload failed, please try again');
  return ((await res.json()) as { secure_url: string }).secure_url;
}
