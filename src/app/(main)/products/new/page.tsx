'use client';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button, ErrorNote, Kbd, Page, Skeleton, confirm, toast } from '@/components/kit';
import { ProductFields, useProductEditor } from '@/components/products/ProductFields';
import { useOrderLink, type OrderLink } from '@/components/products/fromOrder';

/**
 * Full-page "new product" form.
 * From-order mode `?fromOrder=<order id>&productCode=<code>`: the product is being created for a line on an order.
 * - A temporary code (T0007): the design gets the next real number, which replaces the T-number on the order after saving.
 * - Any other code (old orders): the design number is that code, and the line is linked to the new product (productRef, isNewProduct = false).
 */
function NewProductForm({ order }: { order: OrderLink | null }) {
  const router = useRouter();
  const backHref = order ? order.orderHref : '/products';
  const ed = useProductEditor({ lockedNumber: order?.lockedNumber, initial: order?.initial });

  const cancel = async () => {
    if (ed.saving) return;
    if (ed.dirty && !(await confirm({ title: 'Discard this product?', message: 'What you have typed will be lost.', confirmLabel: 'Discard', cancelLabel: 'Keep editing', danger: true }))) return;
    router.push(backHref);
  };
  const save = async (another: boolean) => {
    if (ed.saving || ed.numberLoading) return;
    try {
      const saved = await ed.save();
      if (order) {
        // Link the order line that was waiting for this product. The product is saved either way.
        try { await order.link(saved); }
        catch { toast.error(`${saved.designNumber} was saved, but it could not be linked to the order. Link it from the order page.`); }
      }
      toast.success(`${saved.designNumber} added to the catalogue`, { label: 'Open', onClick: () => router.push(`/products/${saved._id}`) });
      if (another && !order) ed.startAnother();
      else router.push(backHref);
    } catch (e) { toast.error(e); }
  };

  const buttons = (
    <>
      <Button onClick={() => void cancel()}>Cancel</Button>
      {!order && <Button className="hidden sm:inline-flex" disabled={ed.saving || ed.numberLoading} onClick={() => void save(true)}>Save and add another</Button>}
      <Button type="submit" variant="primary" loading={ed.saving} disabled={ed.numberLoading}>Add product</Button>
    </>
  );

  return (
    <form onSubmit={e => { e.preventDefault(); void save(false); }}
      onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); void save(false); } }}>
      <Page title="New product" width="wide" back={{ href: backHref, label: order ? 'Back to order' : 'Catalogue' }}
        subtitle={order ? 'Adding to the catalogue from an order' : 'Only the design number is required'} actions={buttons}>
        <div className="mx-auto max-w-[1180px]">
          {order?.note}
          {ed.touched && ed.problem && <ErrorNote className="mb-4">{ed.problem}</ErrorNote>}
          <ProductFields editor={ed} layout="page" onSaveAnother={order ? undefined : () => void save(true)} />
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <span className="mr-auto hidden items-center gap-1 text-xs text-ink-3 md:flex">
              <Kbd>⌘</Kbd><Kbd>↵</Kbd> save{!order && <span className="ml-2 flex items-center gap-1"><Kbd>⌘</Kbd><Kbd>⇧</Kbd><Kbd>↵</Kbd> save and add another</span>}
            </span>
            {buttons}
          </div>
        </div>
      </Page>
    </form>
  );
}

function NewProduct() {
  const sp = useSearchParams();
  const order = useOrderLink(sp.get('fromOrder') ?? '', sp.get('productCode') ?? '');
  // From an order: wait for the order, so the form starts with what the order line already says.
  if (order && !order.ready) {
    return (
      <Page title="New product" width="wide" back={{ href: order.orderHref, label: 'Back to order' }}>
        <div className="mx-auto grid max-w-[1180px] gap-4 xl:grid-cols-[minmax(0,1fr)_360px]"><Skeleton className="h-72 rounded-lg" /><Skeleton className="h-72 rounded-lg" /></div>
      </Page>
    );
  }
  return <NewProductForm order={order} />;
}

export default function NewProductPage() {
  return <Suspense fallback={null}><NewProduct /></Suspense>;
}
