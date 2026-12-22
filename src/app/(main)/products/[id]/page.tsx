'use client';
import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight, Copy, MoreHorizontal, PackageX, Pencil, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ApiError, api, dropProduct, keys, prefetchProduct, useOrders, useProduct, useProducts } from '@/lib/client';
import { buildQueueCode } from '@/lib/catalog';
import { designNum, plural, type Product, type ProductLite } from '@/lib/domain';
import { Button, Card, EmptyState, ErrorNote, IconButton, Input, Kbd, LinkButton, Menu, Modal, Page, Skeleton, confirm, toast } from '@/components/kit';
import { DesignPanel, LookSizeControl, StatusControl } from '@/components/product-detail/DesignPanel';
import { HistoryPanel } from '@/components/product-detail/History';
import { AddVersionDrawer, SpecPanel } from '@/components/product-detail/SpecPanel';
import { StonesPanel, useStoneDraft } from '@/components/product-detail/StonesPanel';
import { LinkedPanel, UsagePanel, ordersUsing, usageCounts } from '@/components/product-detail/Usage';
import { Viewer } from '@/components/product-detail/Viewer';
import { slotsOf, useProductEditor, type ProductEditor, type Slot } from '@/components/product-detail/editor';
import { CopyButton } from '@/components/product-detail/fields';

// Two columns on a wide screen: the design (picture and what it is) stays in view on the left, its versions scroll on the right.
const GRID = 'grid gap-4 xl:grid-cols-[minmax(340px,1fr)_minmax(0,760px)] xl:items-start 2xl:grid-cols-[500px_minmax(0,1fr)]';
const LEFT = 'contents xl:sticky xl:top-[68px] xl:-m-1 xl:block xl:max-h-[calc(100dvh-76px)] xl:space-y-4 xl:overflow-y-auto xl:p-1';
const RIGHT = 'contents xl:block xl:min-w-0 xl:space-y-4';

/** Rename the design number (checked against the rest of the catalogue; the queue code follows). */
function RenameModal({ product, editor, onClose }: { product: Product; editor: ProductEditor; onClose: () => void }) {
  const { byCode } = useProducts();
  const [value, setValue] = useState(product.designNumber);
  const next = value.trim();
  const clash = byCode.get(next);
  const error = !next ? 'Enter a design number.' : clash && clash._id !== product._id ? `${next} is already used by another product.` : '';
  const queueCode = product.categoryCode ? buildQueueCode(next, product.categoryCode, product.styleCode ?? '') : product.queueCode ?? '';
  const save = () => {
    if (error) return;
    if (next !== product.designNumber) editor.update({ designNumber: next, ...(product.categoryCode ? { queueCode } : {}) }).then(() => toast.success(`Design number is now ${next}`), () => {});
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Rename design number" width="sm"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!!error} onClick={save}>Rename</Button></>}>
      <form onSubmit={e => { e.preventDefault(); save(); }}>
        <Input autoFocus className="code" value={value} invalid={!!error && next !== product.designNumber} onChange={e => setValue(e.target.value)} />
        {error ? <p className="mt-1.5 text-xs text-danger">{error}</p> : queueCode ? <p className="mt-1.5 text-xs text-ink-3">Queue code becomes <span className="code text-ink-2">{queueCode}</span></p> : null}
        <p className="mt-2 text-xs text-ink-3">Orders already placed keep pointing at this product.</p>
      </form>
    </Modal>
  );
}

function LoadingBody() {
  return (
    <div className={GRID}>
      <div className={LEFT}><Skeleton className="aspect-[4/3] w-full rounded-lg xl:aspect-square xl:max-h-[calc(100dvh-440px)]" /><Skeleton className="h-[220px] rounded-lg" /></div>
      <div className={RIGHT}><Skeleton className="h-[250px] rounded-lg" /><Skeleton className="h-[320px] rounded-lg" /></div>
    </div>
  );
}

/** The open version: its facts on top, its stone lines underneath. They share the unsaved stone lines so the totals follow the typing. */
function VersionArea({ product, slots, slot, editor, onDirty, onSelect, onAdd, onDelete }:
  { product: Product; slots: Slot[]; slot: Slot; editor: ProductEditor; onDirty: (d: boolean) => void; onSelect: (n: number) => void; onAdd: () => void; onDelete: () => void }) {
  const draft = useStoneDraft(slot, editor, onDirty);
  return (
    <>
      <div className="order-2 min-w-0"><SpecPanel product={product} slots={slots} slot={slot} lines={draft.lines} dirty={draft.dirty} editor={editor} onSelect={onSelect} onAdd={onAdd} onDelete={onDelete} /></div>
      <div className="order-3 min-w-0"><StonesPanel key={slot.number} slot={slot} draft={draft} /></div>
    </>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

function ProductDetail({ id }: { id: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const { data, error, mutate: reload } = useProduct(id);
  const { data: all, byId } = useProducts();
  const { data: orders, isLoading: ordersLoading } = useOrders();
  const editor = useProductEditor(id);

  // The cache keeps showing the previous product while the next one loads; never mix the two.
  const product = data && data._id === id ? data : undefined;
  const lite: ProductLite | undefined = byId.get(id);
  const head = product ?? lite;

  // Previous / next in catalogue order (design number, high to low).
  const { prev, next, position, total } = useMemo(() => {
    const sorted = [...(all ?? [])].sort((a, b) => designNum(b.designNumber) - designNum(a.designNumber) || a.designNumber.localeCompare(b.designNumber));
    const i = sorted.findIndex(p => p._id === id);
    return { prev: i > 0 ? sorted[i - 1] : undefined, next: i >= 0 ? sorted[i + 1] : undefined, position: i + 1, total: sorted.length };
  }, [all, id]);
  useEffect(() => { if (prev) prefetchProduct(prev._id); if (next) prefetchProduct(next._id); }, [prev, next]);

  // Unsaved stone lines: ask before anything that would throw them away.
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  useEffect(() => { dirtyRef.current = dirty; }, [dirty]);
  const leaveOk = useCallback(async () => !dirtyRef.current || confirm({
    title: 'Discard unsaved stone lines?', message: 'The changes to the stone lines have not been saved yet.', danger: true, confirmLabel: 'Discard changes', cancelLabel: 'Keep editing',
  }), []);
  const go = useCallback(async (href: string) => { if (await leaveOk()) { setDirty(false); router.push(href); } }, [leaveOk, router]);
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    // In-app links (sidebar, order rows, linked products): hold the click, ask, then continue.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.origin !== window.location.origin) return;
      if (a.pathname === window.location.pathname) return;
      e.preventDefault(); e.stopPropagation();
      void go(a.pathname + a.search + a.hash);
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', onClick, true);
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', onClick, true); };
  }, [dirty, go]);

  // Keyboard: [ and ] (or ← →) step through the catalogue when no field or dialog has the focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || !el || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      const to = e.key === '[' || e.key === 'ArrowLeft' ? prev : e.key === ']' || e.key === 'ArrowRight' ? next : undefined;
      if (to) { e.preventDefault(); void go(`/products/${to._id}`); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prev, next, go]);

  // The open version lives in the URL, so links and Back keep their place. Written with the browser's own history call
  // (Next keeps useSearchParams in step with it), so switching versions never waits for the server.
  const setQuery = useCallback((patch: Record<string, string | null>) => {
    const q = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) { if (v == null) q.delete(k); else q.set(k, v); }
    const s = q.toString();
    window.history.replaceState(null, '', s ? `${pathname}?${s}` : pathname);
  }, [pathname]);

  const slots = useMemo(() => (product ? slotsOf(product) : []), [product]);
  const wanted = parseInt(sp.get('v') ?? '1', 10);
  const slot = slots.find(s => s.number === wanted) ?? slots[0];
  const selectVersion = useCallback(async (n: number) => { if (n !== slot?.number && await leaveOk()) { setDirty(false); setQuery({ v: n === 1 ? null : String(n) }); } }, [slot?.number, leaveOk, setQuery]);

  const [addingVersion, setAddingVersion] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const usedIn = useMemo(() => (head ? ordersUsing(orders, head) : []), [orders, head]);

  const deleteVersion = async (n: number) => {
    const s = slots.find(x => x.number === n); if (!s || !product) return;
    if (!(await confirm({ title: `Delete ${s.name ? `“${s.name}” (V${n})` : `version ${n}`}?`, message: `Its size, gold weights and ${plural(s.stoneLines.length, 'stone line')} will be removed. The base product and the other versions stay as they are.`, danger: true, confirmLabel: 'Delete version' }))) return;
    if (slot?.number === n) { setDirty(false); setQuery({ v: null }); }
    editor.run(() => api<Product>(`${keys.product(id)}/versions/${n}`, { method: 'DELETE' }), p => ({ ...p, versions: p.versions.filter(v => v.versionNumber !== n) }))
      .then(() => toast.success(`Version ${n} deleted`), () => {});
  };

  const deleteProduct = async () => {
    if (!head) return;
    const live = usedIn.filter(r => !r.line.isCancelled).length;
    if (!(await confirm({
      title: `Delete ${head.designNumber}?`, danger: true, confirmLabel: 'Delete product',
      message: <>This removes the product with all its versions, stone lines and history. It cannot be undone.{live > 0 && <span className="mt-1.5 block font-medium text-danger">It is on {plural(live, 'order line')}. Those orders keep the design number but lose the link to the catalogue.</span>}</>,
    }))) return;
    try {
      await api(keys.product(id), { method: 'DELETE' });
      setDirty(false); dropProduct(id);
      toast.success(`${head.designNumber} deleted`);
      router.push('/products');
    } catch (e) { toast.error(e); }
  };

  // ── Not found / failed ──────────────────────────────────────────────────────
  if (!product && error) {
    const missing = error instanceof ApiError && (error.status === 404 || error.status === 400);
    return (
      <Page title={lite ? <span className="code">{lite.designNumber}</span> : 'Product'} back={{ href: '/products', label: 'Catalogue' }}>
        {missing
          ? <Card pad={false}><EmptyState icon={<PackageX />} title="This product does not exist" description="It may have been deleted, or the link is wrong." action={<LinkButton href="/products" variant="primary">Back to products</LinkButton>} /></Card>
          : <ErrorNote onRetry={() => void reload()}>{error instanceof Error ? error.message : 'The product could not be loaded.'}</ErrorNote>}
      </Page>
    );
  }

  const title = head ? (
    <span className="inline-flex max-w-full items-center gap-1">
      <span className="code truncate">{head.designNumber}</span>
      <CopyButton text={head.designNumber} label="Copy design number" />
    </span>
  ) : <Skeleton className="h-5 w-32" />;
  const subtitle = head ? [head.category, head.style].filter(Boolean).join(' · ') || 'No category yet' : undefined;
  const setStatus = (s: string) => { void editor.update({ status: s }).catch(() => {}); };
  const setLook = (v: Product['lookSize']) => { void editor.update({ lookSize: v }).catch(() => {}); };

  const actions = (
    <>
      {total > 1 && position > 0 && (
        <span className="flex items-center">
          <IconButton label={prev ? `Previous: ${prev.designNumber} ( [ )` : 'First product'} size="md" disabled={!prev} onClick={() => prev && void go(`/products/${prev._id}`)}><ChevronLeft className="h-4 w-4" /></IconButton>
          <span className="num hidden min-w-[4.5rem] text-center text-xs text-ink-3 sm:block">{position} of {total}</span>
          <IconButton label={next ? `Next: ${next.designNumber} ( ] )` : 'Last product'} size="md" disabled={!next} onClick={() => next && void go(`/products/${next._id}`)}><ChevronRight className="h-4 w-4" /></IconButton>
        </span>
      )}
      {head && <span className="hidden items-center gap-2 md:flex"><LookSizeControl value={head.lookSize} onChange={setLook} /><StatusControl status={head.status} onChange={setStatus} /></span>}
      {head && (
        <Menu items={[
          { label: 'Copy design number', icon: <Copy />, onSelect: () => { void navigator.clipboard.writeText(head.designNumber).then(() => toast.success(`Copied ${head.designNumber}`), () => toast.error('Could not copy.')); } },
          { label: 'Rename design number', icon: <Pencil />, disabled: !product, onSelect: () => setRenaming(true) },
          { label: 'Delete product', icon: <Trash2 />, danger: true, separatorBefore: true, onSelect: () => void deleteProduct() },
        ]} trigger={toggle => <IconButton label="More actions" variant="secondary" size="md" onClick={toggle}><MoreHorizontal className="h-4 w-4" /></IconButton>} />
      )}
    </>
  );

  const counts = usageCounts(usedIn);
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const usage = product && (
    <>
      <Button size="xs" variant="ghost" onClick={() => jump('usage')} className={cn('-ml-1 h-5 px-1 font-normal text-ink-3', counts.open.length > 0 && 'font-medium text-ink')}>
        {counts.open.length > 0 && <span className="size-1.5 rounded-full bg-info" />}
        {ordersLoading && !orders ? 'Orders…' : counts.open.length > 0 ? `On ${plural(counts.open.length, 'open order')}` : counts.orders > 0 ? `${plural(counts.orders, 'past order')}` : 'Not ordered yet'}
      </Button>
      {(product.manufacturingRuns?.length ?? 0) > 0 && <Button size="xs" variant="ghost" onClick={() => jump('usage')} className="h-5 px-1 font-normal text-ink-3">{plural(product.manufacturingRuns.length, 'run')}</Button>}
      {(product.linkedProducts?.length ?? 0) > 0 && <Button size="xs" variant="ghost" onClick={() => jump('linked')} className="h-5 px-1 font-normal text-ink-3">{product.linkedProducts.length} linked</Button>}
    </>
  );

  return (
    <Page title={title} subtitle={subtitle} back={{ href: '/products', label: 'Catalogue' }} actions={actions}>
      {!product || !slot ? <LoadingBody /> : (
        <>
          <div className={cn(GRID, 'pb-14 md:pb-0')}>
            <div className={LEFT}>
              <div className="order-1 min-w-0"><Viewer product={product} editor={editor} /></div>
              <div className="order-4 min-w-0"><DesignPanel product={product} editor={editor} usage={usage} /></div>
            </div>
            <div className={RIGHT}>
              <VersionArea product={product} slots={slots} slot={slot} editor={editor} onDirty={setDirty}
                onSelect={n => void selectVersion(n)} onAdd={() => setAddingVersion(true)} onDelete={() => void deleteVersion(slot.number)} />
              <div className="order-5 min-w-0"><UsagePanel product={product} rows={usedIn} loading={ordersLoading && !orders} /></div>
              <div className="order-6 min-w-0"><LinkedPanel product={product} editor={editor} /></div>
              <div className="order-7 min-w-0"><HistoryPanel product={product} /></div>
              <p className="order-8 hidden items-center justify-center gap-1.5 pt-1 text-xs text-ink-3 md:flex"><Kbd>[</Kbd><Kbd>]</Kbd> previous and next product</p>
            </div>
          </div>

          {/* Phone: status and look size stay within reach while scrolling. */}
          <Card pad={false} className="no-print fixed inset-x-3 bottom-[68px] z-30 flex flex-row items-center gap-2 border-line-strong bg-raised p-1.5 shadow-lift md:hidden">
            <StatusControl block status={product.status} onChange={setStatus} />
            <LookSizeControl short value={product.lookSize} onChange={setLook} />
          </Card>

          {addingVersion && <AddVersionDrawer product={product} from={slot} editor={editor} onClose={() => setAddingVersion(false)} onCreated={n => { setAddingVersion(false); setDirty(false); setQuery({ v: String(n) }); }} />}
          {renaming && <RenameModal product={product} editor={editor} onClose={() => setRenaming(false)} />}
        </>
      )}
    </Page>
  );
}

export default function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense><ProductDetail key={id} id={id} /></Suspense>;
}
