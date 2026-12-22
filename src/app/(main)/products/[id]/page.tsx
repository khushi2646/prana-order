'use client';
import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Copy, Factory, History as HistoryIcon, Layers, Link2, MoreHorizontal, PackageX, Pencil, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ApiError, api, dropProduct, keys, prefetchProduct, useOrders, useProduct, useProducts } from '@/lib/client';
import { PRODUCT_STATUSES, buildQueueCode } from '@/lib/catalog';
import { STATUS_TONE, designNum, plural, type Product, type ProductLite } from '@/lib/domain';
import { Button, Card, EmptyState, ErrorNote, IconButton, Input, Kbd, LinkButton, Menu, Modal, Page, Skeleton, Tabs, confirm, toast, toneClass, toneDot } from '@/components/ui';
import { DetailsCard, LookSizeControl } from '@/components/product-detail/DetailsCard';
import { Gallery } from '@/components/product-detail/Gallery';
import { History, LinkedProducts, ManufacturingRuns, UsedInOrders, VersionsTable, ordersUsing } from '@/components/product-detail/Sections';
import { SlotCard, VersionBar } from '@/components/product-detail/SlotCard';
import { AddVersionDrawer, StoneLinesCard } from '@/components/product-detail/StoneLinesCard';
import { slotsOf, useProductEditor, type ProductEditor } from '@/components/product-detail/editor';
import { CopyButton } from '@/components/product-detail/fields';

type Section = 'versions' | 'linked' | 'orders' | 'runs' | 'history';
const SECTIONS: Section[] = ['versions', 'linked', 'orders', 'runs', 'history'];

// ── Header pieces ─────────────────────────────────────────────────────────────

function StatusControl({ status, onChange, disabled }: { status: string; onChange: (s: string) => void; disabled?: boolean }) {
  const current = status || 'Pending';
  return (
    <Menu align="end" items={PRODUCT_STATUSES.map(s => ({
      label: s, active: s === current, onSelect: () => { if (s !== current) onChange(s); },
      icon: <span className={cn('ml-1 h-2 w-2 rounded-full', toneDot(STATUS_TONE[s] ?? 'neutral'))} />,
    }))}
      trigger={toggle => (
        <button type="button" onClick={toggle} disabled={disabled} title="Change status" aria-label={`Status: ${current}. Change status`}
          className={cn('inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-semibold transition-opacity hover:opacity-85 disabled:opacity-60', toneClass(STATUS_TONE[current] ?? 'neutral'))}>
          <span className={cn('h-2 w-2 rounded-full', toneDot(STATUS_TONE[current] ?? 'neutral'))} />{current}<ChevronDown className="h-3.5 w-3.5 opacity-70" />
        </button>
      )} />
  );
}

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
    <>
      <div className="grid gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
        <Skeleton className="h-[520px] rounded-lg" />
        <div className="space-y-4"><Skeleton className="h-[280px] rounded-lg" /><Skeleton className="h-12 rounded-lg" /><Skeleton className="h-[180px] rounded-lg" /></div>
      </div>
      <Skeleton className="mt-4 h-[240px] rounded-lg" />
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
      if (document.querySelector('[role="dialog"]')) return;
      const to = e.key === '[' || e.key === 'ArrowLeft' ? prev : e.key === ']' || e.key === 'ArrowRight' ? next : undefined;
      if (to) { e.preventDefault(); void go(`/products/${to._id}`); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prev, next, go]);

  // Open version and open section live in the URL, so links and Back keep their place.
  const setQuery = useCallback((patch: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v == null) q.delete(k); else q.set(k, v); }
    const s = q.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  }, [sp, pathname, router]);

  const slots = useMemo(() => (product ? slotsOf(product) : []), [product]);
  const wanted = parseInt(sp.get('v') ?? '1', 10);
  const slot = slots.find(s => s.number === wanted) ?? slots[0];
  const section: Section = SECTIONS.includes(sp.get('tab') as Section) ? (sp.get('tab') as Section) : 'versions';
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
      <Page title={lite ? <span className="code">{lite.designNumber}</span> : 'Product'} back={{ href: '/products', label: 'Products' }}>
        {missing
          ? <Card><EmptyState icon={<PackageX />} title="This product does not exist" description="It may have been deleted, or the link is wrong." action={<LinkButton href="/products" variant="primary">Back to products</LinkButton>} /></Card>
          : <ErrorNote onRetry={() => void reload()}>{error instanceof Error ? error.message : 'The product could not be loaded.'}</ErrorNote>}
      </Page>
    );
  }

  const title = head ? (
    <span className="inline-flex max-w-full items-center gap-1.5">
      <span className="code truncate">{head.designNumber}</span>
      <CopyButton text={head.designNumber} label="Copy design number" />
    </span>
  ) : <Skeleton className="h-8 w-44" />;

  const subtitle = head ? (
    <span className="inline-flex max-w-full items-center gap-1.5">
      {head.queueCode && <><span className="code text-ink-2">{head.queueCode}</span><CopyButton text={head.queueCode} label="Copy queue code" className="-mx-1 h-5 w-5" /><span>·</span></>}
      <span className="truncate">{[head.category, head.style].filter(Boolean).join(' · ') || 'No category yet'}</span>
    </span>
  ) : undefined;

  const actions = (
    <>
      {total > 1 && position > 0 && (
        <span className="mr-1 flex items-center gap-0.5">
          <IconButton label={prev ? `Previous: ${prev.designNumber} ( [ )` : 'First product'} size="md" disabled={!prev} onClick={() => prev && void go(`/products/${prev._id}`)}><ChevronLeft className="h-4 w-4" /></IconButton>
          <span className="num hidden min-w-16 text-center text-xs text-ink-3 sm:block">{position} of {total}</span>
          <IconButton label={next ? `Next: ${next.designNumber} ( ] )` : 'Last product'} size="md" disabled={!next} onClick={() => next && void go(`/products/${next._id}`)}><ChevronRight className="h-4 w-4" /></IconButton>
        </span>
      )}
      {head && <span className="hidden xl:inline-flex"><LookSizeControl value={head.lookSize} onChange={v => { void editor.update({ lookSize: v }).catch(() => {}); }} /></span>}
      {head && <StatusControl status={head.status} onChange={s => { void editor.update({ status: s }).catch(() => {}); }} />}
      {head && (
        <Menu items={[
          { label: 'Copy design number', icon: <Copy />, onSelect: () => { void navigator.clipboard.writeText(head.designNumber).then(() => toast.success(`Copied ${head.designNumber}`), () => toast.error('Could not copy.')); } },
          { label: 'Rename design number', icon: <Pencil />, disabled: !product, onSelect: () => setRenaming(true) },
          { label: 'Delete product', icon: <Trash2 />, danger: true, separatorBefore: true, onSelect: () => void deleteProduct() },
        ]} trigger={toggle => <IconButton label="More actions" variant="secondary" size="md" onClick={toggle}><MoreHorizontal className="h-4 w-4" /></IconButton>} />
      )}
    </>
  );

  return (
    <Page title={title} subtitle={subtitle} back={{ href: '/products', label: 'Products' }} actions={actions}>
      {!product || !slot ? <LoadingBody /> : (
        <>
          <div className="grid items-start gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
            <Gallery product={product} editor={editor} />
            <div className="min-w-0 space-y-4">
              <DetailsCard product={product} editor={editor} />
              <VersionBar slots={slots} active={slot.number} onSelect={n => void selectVersion(n)} onAdd={() => setAddingVersion(true)} />
              <SlotCard key={slot.number} product={product} slot={slot} editor={editor} onDelete={() => void deleteVersion(slot.number)} />
            </div>
          </div>

          <div className="mt-4"><StoneLinesCard key={slot.number} slot={slot} editor={editor} onDirty={setDirty} /></div>

          <Card pad={false} className="mt-4 overflow-hidden">
            <div className="border-b border-line px-4 pt-1">
              <Tabs<Section> value={section} onChange={t => setQuery({ tab: t === 'versions' ? null : t })} tabs={[
                { value: 'versions', label: 'Versions', count: slots.length, icon: <Layers /> },
                { value: 'linked', label: 'Linked products', count: product.linkedProducts?.length ?? 0, icon: <Link2 /> },
                { value: 'orders', label: 'Used in orders', count: usedIn.length, icon: <ClipboardList /> },
                { value: 'runs', label: 'Manufacturing runs', count: product.manufacturingRuns?.length ?? 0, icon: <Factory /> },
                { value: 'history', label: 'History', count: product.changelog?.length ?? 0, icon: <HistoryIcon /> },
              ]} />
            </div>
            {section === 'versions' && <VersionsTable slots={slots} active={slot.number} onSelect={n => void selectVersion(n)} onDelete={n => void deleteVersion(n)} onAdd={() => setAddingVersion(true)} />}
            {section === 'linked' && <LinkedProducts product={product} editor={editor} />}
            {section === 'orders' && <UsedInOrders rows={usedIn} loading={ordersLoading && !orders} />}
            {section === 'runs' && <ManufacturingRuns product={product} />}
            {section === 'history' && <History product={product} />}
          </Card>

          <p className="mt-4 hidden items-center justify-center gap-1.5 text-xs text-ink-3 md:flex">
            <Kbd>[</Kbd><Kbd>]</Kbd> previous / next product
          </p>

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
