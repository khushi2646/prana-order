'use client';
// Writes for one order. Each call updates the shared cache straight away, then confirms with the server;
// on failure the cache is put back and the reason is shown.
import { api, keys, refresh, setOrder } from '@/lib/client';
import type { Order, OrderProduct } from '@/lib/domain';
import { toast } from '@/components/kit';
import { applyLinePatch, isTempLine, nextStage, withProducts } from './lib';

// While several writes to one order are in flight, only the last answer is applied (so a quick second click is never undone by the first reply).
const inFlight = new Map<string, number>();
const begin = (id: string) => inFlight.set(id, (inFlight.get(id) ?? 0) + 1);
const end = (id: string) => { const n = (inFlight.get(id) ?? 1) - 1; if (n <= 0) inFlight.delete(id); else inFlight.set(id, n); return n <= 0; };

async function write(order: Order, optimistic: Order | null, call: () => Promise<Order>): Promise<Order | null> {
  const id = order._id;
  if (optimistic) setOrder(optimistic);
  begin(id);
  try {
    const fresh = await call();
    if (end(id)) setOrder(fresh);
    return fresh;
  } catch (e) {
    const last = end(id);
    if (optimistic) { if (last) setOrder(order); void refresh(keys.order(id)); }
    toast.error(e);
    return null;
  }
}

const lineUrl = (order: Order, index: number) => `/api/orders/${order._id}/products/${index}`;

/** Change fields of the order itself (never `status`: the server works that out). */
export function patchOrder(order: Order, patch: Record<string, unknown>) {
  return write(order, { ...order, ...(patch as Partial<Order>), updatedAt: new Date().toISOString() }, () => api<Order>(keys.order(order._id), { method: 'PATCH', body: patch }));
}
/** Change one product line (stage, quantity, cancel / restore, or a full edit). */
export function patchLine(order: Order, index: number, patch: Partial<OrderProduct>) {
  const products = order.products.map((p, i) => (i === index ? applyLinePatch(p, patch) : p));
  return write(order, withProducts(order, products), () => api<Order>(lineUrl(order, index), { method: 'PATCH', body: patch }));
}
export function removeLine(order: Order, index: number) {
  return write(order, withProducts(order, order.products.filter((_, i) => i !== index)), () => api<Order>(lineUrl(order, index), { method: 'DELETE' }));
}
export function addLine(order: Order, body: Partial<OrderProduct>) {
  return write(order, null, () => api<Order>(`/api/orders/${order._id}/products`, { method: 'POST', body }));
}
export function addFollowUp(order: Order, notes: string, date?: string) {
  return write(order, null, () => api<Order>(`/api/orders/${order._id}/followups`, { method: 'POST', body: { notes, ...(date ? { date } : {}) } }));
}
export function addVendorFollowUp(order: Order, index: number, notes: string) {
  return write(order, null, () => api<Order>(`${lineUrl(order, index)}/followups`, { method: 'POST', body: { notes } }));
}

/** Every live product that is not yet received moves one stage on. One request at a time, so nothing is overwritten. */
export async function advanceAll(order: Order): Promise<{ moved: number; order: Order | null }> {
  let current: Order = order, moved = 0;
  for (let i = 0; i < order.products.length; i++) {
    const p = current.products[i];
    const to = p && !p.isCancelled ? nextStage(p.stage) : null;
    if (!to) continue;
    const fresh = await patchLine(current, i, { stage: to });
    if (!fresh) return { moved, order: null };
    current = fresh; moved++;
  }
  return { moved, order: current };
}

/**
 * A copy for a repeat order: same customer and products, nothing carried over from production.
 * Cancelled lines are left behind. A piece on a temporary number is sent as a new piece, so the server gives the copy a T-number of its own.
 */
export function duplicateOrder(order: Order) {
  return api<Order>(keys.orders, { method: 'POST', body: {
    orderType: order.orderType, customerName: order.customerName, phoneNumber: order.phoneNumber || undefined,
    goldRate: order.goldRate, targetBudget: order.targetBudget ?? undefined, isUrgent: order.isUrgent, remarks: order.remarks || undefined,
    followUps: [],
    products: order.products.filter(p => !p.isCancelled).map(p => ({
      ...p, stage: 'cad', isCancelled: false, vendorFollowUps: [],
      ...(isTempLine(p) ? { isNewProduct: true, productCode: 'T' } : {}),
    })),
  } });
}
