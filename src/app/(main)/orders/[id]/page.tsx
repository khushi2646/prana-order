'use client';
import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, ChevronsRight, ClipboardCopy, Copy, Flame, MoreHorizontal, PackagePlus, Pencil, Plus, Printer, Send, Trash2 } from 'lucide-react';
import { ApiError, api, dropOrder, keys, setOrder, useOrder, useProducts, useProductsFull } from '@/lib/client';
import { activeProducts, fmtDate, isOrderClosed, plural, type Order, type OrderProduct } from '@/lib/domain';
import { Button, EmptyState, IconButton, Kbd, LinkButton, Menu, Page, SectionTitle, Skeleton, confirm, toast } from '@/components/ui';
import { ClosedBadge, DueLabel, OrderTypeBadge, UrgentBadge } from '@/components/domain';
import AddProductDrawer from '@/components/orders/AddProductDrawer';
import { advanceAll, duplicateOrder, patchOrder } from '@/components/order-detail/actions';
import { diamondSummary, isLegacyLine, lineTitle, liteFor, nextStage } from '@/components/order-detail/lib';
import { ProductLineCard } from '@/components/order-detail/ProductLineCard';
import { DiamondSummary } from '@/components/order-detail/DiamondSummary';
import { ActivityCard, FollowUpsCard, OrderDetailsCard, ProgressCard } from '@/components/order-detail/OrderSidebar';
import { EditOrderDrawer } from '@/components/order-detail/EditOrderDrawer';
import { PrintDialog, ShareStatusDialog, printHref } from '@/components/order-detail/dialogs';

type Panel = null | 'add' | 'details' | 'print' | 'share' | { edit: number };

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense fallback={<Loading />}><OrderDetail id={id} /></Suspense>;
}

function Loading() {
  return (
    <Page title={<Skeleton className="h-8 w-72" />} back={{ href: '/orders', label: 'Orders' }}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-3"><Skeleton className="h-44 rounded-lg" /><Skeleton className="h-44 rounded-lg" /></div>
        <div className="space-y-3"><Skeleton className="h-64 rounded-lg" /><Skeleton className="h-32 rounded-lg" /></div>
      </div>
    </Page>
  );
}

function OrderDetail({ id }: { id: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const { data: order, error, isLoading, mutate: reload } = useOrder(id);
  const catalogue = useProducts();
  const refs = useMemo(() => (order?.products ?? []).map(p => (p.productRef ? String(p.productRef) : null)), [order?.products]);
  const { byId: fullById } = useProductsFull(refs);

  // `?add=1` opens the Add product drawer straight away (used right after creating an order).
  const [panel, setPanel] = useState<Panel>(() => (search.get('add') === '1' ? 'add' : null));
  const [advancing, setAdvancing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { if (search.get('add') === '1') router.replace(`/orders/${id}`, { scroll: false }); }, [search, router, id]);

  const titleOf = useCallback((p: OrderProduct) => lineTitle(p, liteFor(p, catalogue)), [catalogue]);
  const summary = useMemo(() => diamondSummary((order?.products ?? []).map(p => ({ product: p, title: titleOf(p) }))), [order?.products, titleOf]);

  const print = useCallback(() => {
    if (!order) return;
    if (order.products.length > 1) setPanel('print'); else window.open(printHref(order), '_blank');
  }, [order]);

  // Keyboard: a = add product, e = edit details, p = print (not while typing or with a dialog open).
  const lastKey = useRef<{ k: string; t: number } | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || !el || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return;
      if (document.querySelector('[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      // "g …" and "n …" are the app-wide two-key shortcuts: leave their second key alone.
      const chained = lastKey.current && Date.now() - lastKey.current.t < 900 && (lastKey.current.k === 'g' || lastKey.current.k === 'n');
      lastKey.current = { k, t: Date.now() };
      if (chained || !order) return;
      if (k === 'a') { e.preventDefault(); setPanel('add'); }
      else if (k === 'e') { e.preventDefault(); setPanel('details'); }
      else if (k === 'p') { e.preventDefault(); print(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [order, print]);

  if (leaving) return null;
  if (!order) {
    if (isLoading || (!error && !order)) return <Loading />;
    const missing = error instanceof ApiError && (error.status === 404 || error.status === 400);
    return (
      <Page title="Order" back={{ href: '/orders', label: 'Orders' }}>
        <EmptyState icon={<PackagePlus />} title={missing ? 'This order does not exist' : 'The order could not be loaded'}
          description={missing ? 'It may have been deleted.' : 'Check the connection and try again.'}
          action={missing ? <LinkButton href="/orders" variant="primary">Back to orders</LinkButton> : <Button variant="primary" onClick={() => { void reload(); }}>Try again</Button>} />
      </Page>
    );
  }

  const closed = isOrderClosed(order);
  const live = activeProducts(order.products);
  const movable = live.filter(p => nextStage(p.stage)).length;
  const legacy = order.products.filter(isLegacyLine).length;

  const moveAll = async () => {
    if (!movable || advancing) return;
    if (!(await confirm({ title: `Move ${plural(movable, 'product')} to the next stage?`, message: 'Each product that is not yet received moves one stage forward. Cancelled products are left alone.', confirmLabel: 'Move all' }))) return;
    setAdvancing(true);
    const res = await advanceAll(order);
    setAdvancing(false);
    if (res.order) toast.success(isOrderClosed(res.order) ? `${plural(res.moved, 'product')} moved. The order is now closed.` : `${plural(res.moved, 'product')} moved to the next stage`);
  };
  const duplicate = async () => {
    const cancelled = order.products.length - live.length;
    if (!(await confirm({ title: `Duplicate ${order.orderId}?`, confirmLabel: 'Duplicate',
      message: `A new order is created for ${order.customerName} with the same ${plural(order.products.length, 'product')}, all back at CAD. Follow-ups and the delivery date are not copied.${cancelled ? ` ${plural(cancelled, 'cancelled product')} will be active again on the copy.` : ''}` }))) return;
    try {
      const copy = await duplicateOrder(order);
      setOrder(copy);
      toast.success(`${copy.orderId} created from ${order.orderId}`);
      router.push(`/orders/${copy._id}`);
    } catch (e) { toast.error(e); }
  };
  const remove = async () => {
    if (!(await confirm({ title: `Delete ${order.orderId}?`, message: `The order for ${order.customerName} and its ${plural(order.products.length, 'product')} are deleted. This cannot be undone.`, danger: true, confirmLabel: 'Delete order' }))) return;
    try {
      await api(keys.order(order._id), { method: 'DELETE' });
      setLeaving(true);
      router.push('/orders');
      dropOrder(order._id);
      toast.success(`${order.orderId} deleted`);
    } catch (e) { toast.error(e); }
  };
  const copyNumber = async () => { try { await navigator.clipboard.writeText(order.orderId); toast.success(`${order.orderId} copied`); } catch { toast.error('Could not copy'); } };

  return (
    <>
      <Page back={{ href: '/orders', label: 'Orders' }}
        title={<><span className="code text-[0.82em]">{order.orderId}</span><span className="mx-2 text-ink-3">·</span>{order.customerName}</>}
        subtitle={(
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-normal">
            <OrderTypeBadge type={order.orderType} />
            {order.isUrgent && <UrgentBadge />}
            {closed && <ClosedBadge />}
            <DueLabel order={order} />
          </span>
        )}
        actions={<>
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setPanel('add')} title="Add product (A)" aria-label="Add product" className="max-sm:w-9 max-sm:px-0"><span className="max-sm:hidden">Add product</span></Button>
          <Button icon={<Printer className="h-4 w-4" />} onClick={print} title="Print summary (P)" aria-label="Print summary" className="max-sm:w-9 max-sm:px-0"><span className="max-sm:hidden">Print</span></Button>
          <Menu trigger={toggle => <IconButton label="More actions" size="md" variant="secondary" onClick={toggle}><MoreHorizontal className="h-4 w-4" /></IconButton>}
            items={[
              { label: 'Edit details', icon: <Pencil />, hint: <Kbd>E</Kbd>, onSelect: () => setPanel('details') },
              { label: order.isUrgent ? 'Remove urgent' : 'Mark urgent', icon: <Flame />, onSelect: () => { void patchOrder(order, { isUrgent: !order.isUrgent }); } },
              { label: 'Status for customer', icon: <Send />, onSelect: () => setPanel('share'), disabled: !live.length },
              { label: 'Move all to next stage', icon: <ChevronsRight />, onSelect: () => { void moveAll(); }, disabled: !movable },
              { label: 'Duplicate order', icon: <Copy />, onSelect: () => { void duplicate(); }, separatorBefore: true },
              { label: 'Copy order number', icon: <ClipboardCopy />, onSelect: () => { void copyNumber(); } },
              { label: 'Delete order', icon: <Trash2 />, danger: true, onSelect: () => { void remove(); }, separatorBefore: true },
            ]} />
        </>}>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* ── Products + diamond summary ─────────────────────────────────── */}
          <div className="min-w-0 space-y-4">
            {closed && (
              <div className="flex items-start gap-2.5 rounded-lg bg-ok-soft px-4 py-3 text-sm text-ok">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <p><b className="font-semibold">This order is closed{order.closedAt ? ` · Closed on ${fmtDate(order.closedAt)}` : ''}.</b> Every product is marked Order received. Moving a product back, or adding one, reopens it.</p>
              </div>
            )}
            <section>
              <SectionTitle count={order.products.length || undefined}
                action={order.products.length > 0 ? <Button size="sm" variant="ghost" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setPanel('add')}>Add product</Button> : undefined}>
                Products
              </SectionTitle>
              {legacy > 0 && <p className="mb-2 text-xs text-ink-3">{plural(legacy, 'product')} on this order {legacy === 1 ? 'is' : 'are'} not in the catalogue yet.</p>}
              {order.products.length === 0 ? (
                <div className="card">
                  <EmptyState icon={<PackagePlus />} title="No products on this order yet" description="Pick a product from the catalogue, or record a piece a vendor is making."
                    action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setPanel('add')}>Add product</Button>} />
                </div>
              ) : (
                <div className="space-y-3">
                  {order.products.map((p, i) => (
                    <ProductLineCard key={i} order={order} index={i} product={p} lite={liteFor(p, catalogue)} full={p.productRef ? fullById.get(String(p.productRef)) : undefined} onEdit={() => setPanel({ edit: i })} />
                  ))}
                </div>
              )}
            </section>
            <DiamondSummary rows={summary} />
            <p className="hidden text-xs text-ink-3 lg:block">
              <Kbd>A</Kbd> add product <span className="mx-1.5">·</span> <Kbd>E</Kbd> edit details <span className="mx-1.5">·</span> <Kbd>P</Kbd> print <span className="mx-1.5">·</span>
              <Link href="/stock-check" className="hover:text-brand hover:underline">Check these stones against stock</Link>
            </p>
          </div>

          {/* ── Side column (below the products on phones) ─────────────────── */}
          <aside className="space-y-4">
            <OrderDetailsCard order={order} onEditAll={() => setPanel('details')} />
            <ProgressCard order={order} advancing={advancing} onAdvanceAll={moveAll} onShare={() => setPanel('share')} />
            <FollowUpsCard order={order} />
            <ActivityCard order={order} />
          </aside>
        </div>
      </Page>

      <AddProductDrawer open={panel === 'add' || (typeof panel === 'object' && panel !== null)} order={order as Order}
        editIndex={typeof panel === 'object' && panel !== null ? panel.edit : null} onClose={() => setPanel(null)} />
      <EditOrderDrawer open={panel === 'details'} order={order} onClose={() => setPanel(null)} />
      <PrintDialog open={panel === 'print'} order={order} titleOf={titleOf} onClose={() => setPanel(null)} />
      <ShareStatusDialog open={panel === 'share'} order={order} titleOf={titleOf} onClose={() => setPanel(null)} />
    </>
  );
}
