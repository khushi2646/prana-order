'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, keys, mutate, prefetchOrder, prefetchProduct, useProducts } from '@/lib/client';
import { fmtDate, goldColoursOf, isOrderClosed, plural, type Order, type OrderProduct, type Product, type ProductLite } from '@/lib/domain';
import { Badge, Button, IconButton, Modal, Skeleton, toast } from '@/components/kit';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import { ClosedBadge, DueLabel, ProductPicker, StageBadge, StatusBadge, Thumb } from '@/components/domain';
import type { ProductEditor } from './editor';
import { Panel } from './fields';

// ── Orders ────────────────────────────────────────────────────────────────────

export interface UsageRow { order: Order; line: OrderProduct; key: string }
/** Order lines that are this product: matched by the stored product reference, or by design number on lines without one. */
export function ordersUsing(orders: Order[] | undefined, product: { _id: string; designNumber: string }): UsageRow[] {
  const rows: UsageRow[] = [];
  for (const o of orders ?? []) {
    o.products.forEach((p, i) => {
      if (p.isVendorProduct) return;
      if (p.productRef ? String(p.productRef) === product._id : p.productCode === product.designNumber) rows.push({ order: o, line: p, key: `${o._id}-${i}` });
    });
  }
  return rows.sort((a, b) => b.order.createdAt.localeCompare(a.order.createdAt));
}
/** Counts for the short summary near the top of the page. */
export function usageCounts(rows: UsageRow[]) {
  const live = rows.filter(r => !r.line.isCancelled);
  const open = live.filter(r => !isOrderClosed(r.order));
  return { live, open, pieces: live.reduce((n, r) => n + (r.line.quantity || 0), 0), openPieces: open.reduce((n, r) => n + (r.line.quantity || 0), 0), orders: new Set(live.map(r => r.order._id)).size };
}

/** A table row that opens an order: the whole row is clickable, the order number is the real link (keyboard, new tab). */
function useOpenOrder() {
  return (id: string) => ({
    onMouseEnter: () => prefetchOrder(id),
    // Goes through the row's own link, so the page's "unsaved stone lines" check still sees it.
    onClick: (e: React.MouseEvent<HTMLElement>) => { if (!(e.target as HTMLElement).closest('a')) e.currentTarget.querySelector('a')?.click(); },
  });
}
const cell = 'h-10 px-2 py-1 first:pl-4 last:pr-4';

function OrderRow({ order: o, line: p }: Omit<UsageRow, 'key'>) {
  const closed = isOrderClosed(o);
  const open = useOpenOrder();
  const customer = o.customerName || (o.orderType === 'stock' ? 'Stock' : '—');
  const due = closed ? <span className="flex items-center gap-2"><span className="num text-xs text-ink-3">{o.deliveryDate ? fmtDate(o.deliveryDate) : ''}</span><ClosedBadge /></span> : <DueLabel order={o} />;
  return (
    <TableRow {...open(o._id)} className={cn('cursor-pointer', p.isCancelled && 'opacity-60')}>
      {/* Phone: order and customer share the first cell, stage and due date the last one. */}
      <TableCell className={cn(cell, 'truncate sm:w-[88px]')}>
        <Link href={`/orders/${o._id}`} onFocus={() => prefetchOrder(o._id)} className="code text-sm font-medium text-ink hover:underline">{o.orderId}</Link>
        <span className="block truncate text-xs text-ink-2 sm:hidden">{customer}</span>
      </TableCell>
      <TableCell className={cn(cell, 'hidden truncate text-ink-2 sm:table-cell')}>{customer}</TableCell>
      <TableCell className={cn(cell, 'num w-12 text-right text-ink')}>× {p.quantity}</TableCell>
      <TableCell className={cn(cell, 'hidden w-32 truncate text-xs text-ink-3 lg:table-cell')}>{[p.goldCarat, goldColoursOf(p).join(' / ')].filter(Boolean).join(' · ') || '—'}</TableCell>
      <TableCell className={cn(cell, 'w-[172px] sm:w-[116px]')}>
        {p.isCancelled ? <Badge tone="danger">Cancelled</Badge> : <StageBadge stage={p.stage} />}
        <span className="mt-1 flex sm:hidden">{due}</span>
      </TableCell>
      <TableCell className={cn(cell, 'hidden w-44 text-right sm:table-cell')}><span className="flex justify-end">{due}</span></TableCell>
    </TableRow>
  );
}

/** Open and past orders that include this design, and every manufacturing run logged for it. */
export function UsagePanel({ product, rows, loading }: { product: Product; rows: UsageRow[]; loading: boolean }) {
  const c = usageCounts(rows);
  const open = rows.filter(r => !isOrderClosed(r.order) && !r.line.isCancelled);
  const past = rows.filter(r => isOrderClosed(r.order) || r.line.isCancelled);
  const runs = [...(product.manufacturingRuns ?? [])].sort((a, b) => b.runNumber - a.runNumber);
  const [allPast, setAllPast] = useState(false);
  const openOrder = useOpenOrder();
  const shownPast = allPast ? past : past.slice(0, 5);
  const head = 'flex h-8 items-center justify-between border-b border-line bg-sunken/50 px-4 text-xs font-medium text-ink-3';

  return (
    <Panel id="usage" title="Where it is used"
      note={loading ? undefined : rows.length ? `${plural(c.pieces, 'piece')} on ${plural(c.orders, 'order')}${runs.length ? ` · ${plural(runs.length, 'run')}` : ''}` : runs.length ? plural(runs.length, 'run') : 'not ordered yet'}>
      {loading ? <div className="space-y-2 p-4">{[0, 1, 2].map(i => <Skeleton key={i} className="h-8" />)}</div> : (
        <>
          <div className={head}><span>Open orders</span><span className="num">{open.length ? `${plural(c.openPieces, 'piece')} to make` : ''}</span></div>
          {open.length === 0
            ? <p className="px-4 py-3 text-sm text-ink-3">{rows.length ? 'No open order includes this design right now.' : 'No order includes this design yet. Orders that do will be listed here with their stage and due date.'}</p>
            : <Table className="table-fixed"><TableBody>{open.map(r => <OrderRow key={r.key} order={r.order} line={r.line} />)}</TableBody></Table>}

          {past.length > 0 && (
            <>
              <div className={cn(head, 'border-t')}><span>Past orders</span><span className="num">{past.length}</span></div>
              <Table className="table-fixed"><TableBody>{shownPast.map(r => <OrderRow key={r.key} order={r.order} line={r.line} />)}</TableBody></Table>
              {past.length > shownPast.length && <div className="border-t border-line px-2 py-1"><Button size="xs" variant="ghost" className="text-ink-3" onClick={() => setAllPast(true)}>Show all {past.length} past orders</Button></div>}
            </>
          )}

          <div className={cn(head, 'border-t')}><span>Manufacturing runs</span><span className="num">{runs.length || ''}</span></div>
          {runs.length === 0
            ? <p className="px-4 py-3 text-sm text-ink-3">No runs yet. A run is logged each time this design goes into manufacturing on an order.</p>
            : (
              <Table className="table-fixed">
                <TableBody>
                  {runs.map(r => {
                    const to = r.orderId && r.orderMongoId ? String(r.orderMongoId) : null;
                    return (
                      <TableRow key={r._id ?? r.runNumber} {...(to ? openOrder(to) : {})} className={to ? 'cursor-pointer' : 'hover:bg-transparent'}>
                        <TableCell className={cn(cell, 'code w-40 truncate font-medium text-ink')}>{product.designNumber}-{String(r.runNumber).padStart(3, '0')}</TableCell>
                        <TableCell className={cn(cell, 'code max-w-0 truncate text-ink-2')}>
                          {to ? <Link href={`/orders/${to}`} className="hover:underline">{r.orderId}</Link> : r.orderId || 'No order'}
                          {r.productCode && r.productCode !== product.designNumber && <span className="text-ink-3"> · as {r.productCode}</span>}
                        </TableCell>
                        <TableCell className={cn(cell, 'num w-28 text-right text-xs text-ink-3')}>{fmtDate(r.createdAt)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
        </>
      )}
    </Panel>
  );
}

// ── Linked products ───────────────────────────────────────────────────────────

/** Matching pieces (the earrings that go with a pendant). The link is stored on both products. */
export function LinkedPanel({ product, editor }: { product: Product; editor: ProductEditor }) {
  const { byId, isLoading } = useProducts();
  const [picking, setPicking] = useState(false);
  const ids = useMemo(() => (product.linkedProducts ?? []).map(String), [product.linkedProducts]);
  const exclude = useMemo(() => [product._id, ...ids], [product._id, ids]);

  const change = (target: ProductLite, method: 'POST' | 'DELETE') => editor.run(
    () => api<Product>(`${keys.product(product._id)}/links`, { method, body: { targetId: target._id } }),
    p => ({ ...p, linkedProducts: method === 'POST' ? [...ids, target._id] : ids.filter(x => x !== target._id) }),
  ).then(() => { void mutate(keys.product(target._id)); });   // the link is stored on both products

  const link = (target: ProductLite) => { setPicking(false); change(target, 'POST').then(() => toast.success(`Linked with ${target.designNumber}`), () => {}); };
  const unlink = (target: ProductLite) => {
    change(target, 'DELETE').then(() => toast.success(`Unlinked ${target.designNumber}`, { label: 'Undo', onClick: () => { change(target, 'POST').catch(() => {}); } }), () => {});
  };

  return (
    <Panel id="linked" title="Linked products" note={ids.length ? ids.length : 'matching pieces'}
      action={<Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setPicking(true)}>Link a product</Button>}>
      {ids.length === 0 ? <p className="px-4 py-3 text-sm text-ink-3">Nothing linked. Link the pieces that go together, such as the earrings for a pendant; the link shows on both products.</p> : (
        <div className="grid gap-px overflow-hidden rounded-b-lg bg-line sm:grid-cols-2">
          {ids.map(lid => {
            const p = byId.get(lid);
            if (!p) return isLoading ? <div key={lid} className="bg-surface p-2"><Skeleton className="h-12" /></div> : <div key={lid} className="flex h-16 items-center bg-surface px-4 text-sm text-ink-3">This product no longer exists.</div>;
            return (
              <div key={lid} className="group relative flex items-center bg-surface transition-colors hover:bg-sunken/60">
                <Link href={`/products/${lid}`} onMouseEnter={() => prefetchProduct(lid)} onFocus={() => prefetchProduct(lid)} className="flex min-w-0 flex-1 items-center gap-3 py-2 pl-4 pr-1">
                  <Thumb src={p.cadImageUrl || p.referenceImageUrl} size={120} className="h-12 w-12 rounded-md border border-line" />
                  <span className="min-w-0 flex-1">
                    <span className="code block truncate text-sm font-medium text-ink">{p.designNumber}</span>
                    <span className="block truncate text-xs text-ink-3">{[p.category, p.style].filter(Boolean).join(' · ') || 'No details yet'}</span>
                  </span>
                  <StatusBadge status={p.status} />
                </Link>
                <IconButton label={`Unlink ${p.designNumber}`} className="mr-2" onClick={() => unlink(p)}><X className="h-3.5 w-3.5" /></IconButton>
              </div>
            );
          })}
          {ids.length % 2 === 1 && <div className="hidden bg-surface sm:block" />}
        </div>
      )}
      <Modal open={picking} onClose={() => setPicking(false)} title={`Link a product with ${product.designNumber}`} width="lg">
        <ProductPicker onPick={link} exclude={exclude} placeholder="Search the catalogue by design number, category or style…" />
      </Modal>
    </Panel>
  );
}
