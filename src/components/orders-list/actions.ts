'use client';
// Writes used by the orders list, the lines view and the board. Each one updates the shared cache first
// so the screen reacts instantly, then confirms with the server and rolls back if the save fails.
import { useMemo } from 'react';
import { useSWRConfig, type ScopedMutator } from 'swr';
import { api, dropOrder as dropOrderShared, keys, setOrder as setOrderShared } from '@/lib/client';
import { isOrderClosed, shouldBeClosed, stageMeta, type Order, type Stage } from '@/lib/domain';
import { confirm, toast } from '@/components/kit';
import { lineTitle } from './query';

// Saves for one order run one after another, so two quick moves cannot overwrite each other.
const queue = new Map<string, Promise<unknown>>();
function inOrder<T>(id: string, job: () => Promise<T>): Promise<T> {
  const run = (queue.get(id) ?? Promise.resolve()).catch(() => {}).then(job);
  queue.set(id, run);
  void run.catch(() => {}).finally(() => { if (queue.get(id) === run) queue.delete(id); });
  return run;
}

/**
 * The app's SWR cache is a custom provider (see shell/Providers), and the module-level `mutate` / `setOrder` /
 * `dropOrder` in lib/client are bound to SWR's default cache, so on their own they do not reach the cache the hooks
 * read. These helpers do the same job through the provider's own `mutate`; the shared ones are still called so
 * nothing changes once they are bound to the right cache.
 */
export function makeOrderActions(mutate: ScopedMutator) {
  const patchList = (id: string, fn: (o: Order) => Order) =>
    mutate<Order[]>(keys.orders, list => list?.map(o => (o._id === id ? fn(o) : o)), { revalidate: false });
  const putBack = (order: Order) => { void patchList(order._id, () => order); void mutate(keys.orders); };
  /** Put a saved order (as returned by the server) into the cache. */
  const setOrder = (order: Order) => {
    void mutate(keys.order(order._id), order, { revalidate: false });
    void mutate<Order[]>(keys.orders, list => (!list ? list : list.some(o => o._id === order._id) ? list.map(o => (o._id === order._id ? order : o)) : [order, ...list]), { revalidate: false });
    setOrderShared(order);
  };
  const dropOrder = (id: string) => {
    void mutate<Order[]>(keys.orders, list => list?.filter(o => o._id !== id), { revalidate: false });
    void mutate(keys.order(id), undefined, { revalidate: false });
    dropOrderShared(id);
  };

  /** Move one order line to another stage. Closing the order (every product received) shows an Undo toast. */
  async function moveLine(order: Order, index: number, stage: Stage, opts?: { undo?: boolean }): Promise<void> {
    const line = order.products[index];
    if (!line || line.stage === stage) return;
    const from = line.stage;
    const wasClosed = isOrderClosed(order);
    // Local preview only — the server works out the real status on save.
    void patchList(order._id, o => {
      const products = o.products.map((p, i) => (i === index ? { ...p, stage } : p));
      const closed = shouldBeClosed(products);
      return { ...o, products, status: closed ? 'closed' : 'open', ...(closed ? {} : { offBoard: false }) };
    });
    try {
      const updated = await inOrder(order._id, () => api<Order>(`/api/orders/${order._id}/products/${index}`, { method: 'PATCH', body: { stage } }));
      setOrder(updated);
      const closed = isOrderClosed(updated);
      if (closed && !wasClosed) {
        toast.success(`${updated.orderId} closed — all products received`, { label: 'Undo', onClick: () => void moveLine(updated, index, from, { undo: true }) });
      } else if (!closed && wasClosed) {
        toast.info(opts?.undo ? `${updated.orderId} reopened — ${lineTitle(line)} is back in ${stageMeta(from).label}` : `${updated.orderId} reopened`);
      }
    } catch (e) {
      putBack(order);
      toast.error(e);
    }
  }

  /** Remove one line from its order (asks first). */
  async function removeLine(order: Order, index: number): Promise<void> {
    const line = order.products[index];
    if (!line) return;
    const ok = await confirm({ title: `Remove ${lineTitle(line)} from ${order.orderId}?`, message: 'The product is taken off this order. This cannot be undone.', danger: true, confirmLabel: 'Remove' });
    if (!ok) return;
    const wasClosed = isOrderClosed(order);
    void patchList(order._id, o => ({ ...o, products: o.products.filter((_, i) => i !== index) }));
    try {
      const updated = await inOrder(order._id, () => api<Order>(`/api/orders/${order._id}/products/${index}`, { method: 'DELETE' }));
      setOrder(updated);
      toast.success(isOrderClosed(updated) && !wasClosed ? `Removed — ${updated.orderId} closed, all products received` : `Removed from ${updated.orderId}`);
    } catch (e) {
      putBack(order);
      toast.error(e);
    }
  }

  async function setUrgent(order: Order, isUrgent: boolean): Promise<void> {
    void patchList(order._id, o => ({ ...o, isUrgent }));
    try {
      setOrder(await inOrder(order._id, () => api<Order>(`/api/orders/${order._id}`, { method: 'PATCH', body: { isUrgent } })));
      toast.success(isUrgent ? `${order.orderId} marked urgent` : `${order.orderId} is no longer urgent`);
    } catch (e) {
      putBack(order);
      toast.error(e);
    }
  }

  /**
   * Take a closed order's cards off the board (or put them back). Nothing is deleted: the order stays in the list under Closed.
   * The server puts an order back on the board by itself when it reopens.
   */
  async function setOffBoard(orders: Order[], offBoard: boolean, opts?: { quiet?: boolean }): Promise<void> {
    if (!orders.length) return;
    for (const o of orders) void patchList(o._id, x => ({ ...x, offBoard }));
    const results = await Promise.allSettled(orders.map(o => inOrder(o._id, () => api<Order>(`/api/orders/${o._id}`, { method: 'PATCH', body: { offBoard } }))));
    const saved: Order[] = [];
    results.forEach((r, i) => { if (r.status === 'fulfilled') { setOrder(r.value); saved.push(r.value); } else { putBack(orders[i]); toast.error(r.reason); } });
    if (!saved.length || opts?.quiet) return;
    const what = saved.length === 1 ? saved[0].orderId : `${saved.length} closed orders`;
    if (offBoard) toast.success(`${what} cleared from the board`, { label: 'Undo', onClick: () => void setOffBoard(saved, false) });
    else toast.info(`${what} back on the board`);
  }
  /** "Clear all" on the Order Received column: asks first, because it takes several orders off at once. */
  async function clearBoard(orders: Order[]): Promise<void> {
    if (!orders.length) return;
    const ok = await confirm({
      title: orders.length === 1 ? `Clear ${orders[0].orderId} from the board?` : `Clear ${orders.length} closed orders from the board?`,
      message: 'Their cards leave the Order Received column. Nothing is deleted: the orders stay in the orders list under Closed.',
      confirmLabel: 'Clear all',
    });
    if (ok) await setOffBoard(orders, true);
  }

  /** Copy an order: same customer and products, production restarted at CAD, no follow-ups, no delivery date. */
  async function duplicateOrder(order: Order): Promise<Order | null> {
    const lines = order.products.filter(p => !p.isCancelled);
    const ok = await confirm({
      title: `Duplicate ${order.orderId}?`,
      message: `A new order is created for ${order.customerName} with ${lines.length === 1 ? 'the same product' : `the same ${lines.length} products`}, all starting at CAD. Follow-ups are not copied and the delivery date is left empty.`,
      confirmLabel: 'Duplicate',
    });
    if (!ok) return null;
    try {
      const created = await api<Order>('/api/orders', { method: 'POST', body: {
        orderType: order.orderType, customerName: order.customerName, phoneNumber: order.phoneNumber || undefined,
        goldRate: order.goldRate, targetBudget: order.targetBudget ?? undefined, isUrgent: order.isUrgent, remarks: order.remarks || undefined,
        // A piece with no catalogue design yet (temporary T-number) gets a fresh number from the server, in place.
        products: lines.map(p => ({ ...p, stage: 'cad', vendorFollowUps: [], ...(p.isNewProduct && !p.productRef && !p.isVendorProduct ? { productCode: 'T' } : {}) })),
      } });
      setOrder(created);
      return created;
    } catch (e) {
      toast.error(e);
      return null;
    }
  }

  async function deleteOrder(order: Order): Promise<boolean> {
    const n = order.products.length;
    const ok = await confirm({
      title: `Delete ${order.orderId}?`,
      message: `${order.customerName}${n ? ` · ${n} ${n === 1 ? 'product' : 'products'}` : ''}. The order and its follow-ups are deleted for good.`,
      danger: true, confirmLabel: 'Delete order',
    });
    if (!ok) return false;
    try {
      await api(`/api/orders/${order._id}`, { method: 'DELETE' });
      dropOrder(order._id);
      toast.success(`${order.orderId} deleted`);
      return true;
    } catch (e) {
      toast.error(e);
      return false;
    }
  }

  return { setOrder, dropOrder, moveLine, removeLine, setUrgent, setOffBoard, clearBoard, duplicateOrder, deleteOrder };
}

export type OrderActions = ReturnType<typeof makeOrderActions>;
export function useOrderActions(): OrderActions {
  const { mutate } = useSWRConfig();
  return useMemo(() => makeOrderActions(mutate), [mutate]);
}
