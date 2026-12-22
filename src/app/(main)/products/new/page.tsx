'use client';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Link2 } from 'lucide-react';
import { api, setOrder } from '@/lib/client';
import type { Order } from '@/lib/domain';
import { Button, ErrorNote, Kbd, Page, toast } from '@/components/ui';
import { ProductFields, useProductEditor } from '@/components/products/ProductFields';

/**
 * Full-page "new product" form.
 * Legacy mode `?fromOrder=<order id>&productCode=<code>`: an old order line was added before its product existed.
 * The design number comes from that line, and after saving the line is linked to the new product (productRef, isNewProduct = false).
 */
function NewProduct() {
  const router = useRouter();
  const sp = useSearchParams();
  const fromOrder = sp.get('fromOrder') ?? '';
  const productCode = sp.get('productCode') ?? '';
  const backHref = fromOrder ? `/orders/${fromOrder}` : '/products';
  const ed = useProductEditor({ lockedNumber: productCode || undefined });

  const save = async (another: boolean) => {
    if (ed.saving) return;
    try {
      const saved = await ed.save();
      if (fromOrder && productCode) {
        // Link the order line that was waiting for this product. The product is saved either way.
        try {
          const order = await api<Order>(`/api/orders/${fromOrder}`);
          const idx = order.products.findIndex(p => p.productCode === productCode);
          if (idx !== -1) setOrder(await api<Order>(`/api/orders/${fromOrder}/products/${idx}`, { method: 'PATCH', body: { productRef: saved._id, isNewProduct: false } }));
        } catch { toast.error(`${saved.designNumber} was saved, but it could not be linked to the order. Link it from the order page.`); }
      }
      toast.success(`${saved.designNumber} added to the catalogue`, { label: 'Open', onClick: () => router.push(`/products/${saved._id}`) });
      if (another) { ed.startAnother(); window.scrollTo({ top: 0 }); document.getElementById('main')?.scrollTo({ top: 0 }); }
      else router.push(backHref);
    } catch (e) { toast.error(e); }
  };

  const buttons = (
    <>
      <Button onClick={() => router.push(backHref)}>Cancel</Button>
      {!fromOrder && <Button className="hidden sm:inline-flex" disabled={ed.saving || ed.numberLoading} onClick={() => void save(true)}>Save and add another</Button>}
      <Button type="submit" variant="primary" loading={ed.saving} disabled={ed.numberLoading}>Add product</Button>
    </>
  );

  return (
    <form onSubmit={e => { e.preventDefault(); void save(false); }}
      onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); void save(false); } }}>
      <Page title="New product" width="default" back={{ href: backHref, label: fromOrder ? 'Back to order' : 'Products' }}
        subtitle={fromOrder ? 'Adding to the catalogue from an order' : 'Only the design number is required'} actions={buttons}>
        {fromOrder && (
          <p className="mb-4 flex items-center gap-2 rounded-md bg-info-soft px-3 py-2 text-sm text-info">
            <Link2 className="h-4 w-4 shrink-0" />
            <span>After saving, the order line <span className="code font-semibold">{productCode}</span> is linked to this product automatically.</span>
          </p>
        )}
        {ed.touched && ed.problem && <ErrorNote className="mb-4">{ed.problem}</ErrorNote>}
        <ProductFields editor={ed} layout="page" />
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto hidden items-center gap-1 text-xs text-ink-3 md:flex"><Kbd>⌘</Kbd><Kbd>↵</Kbd> to save</span>
          {buttons}
        </div>
      </Page>
    </form>
  );
}

export default function NewProductPage() {
  return <Suspense fallback={null}><NewProduct /></Suspense>;
}
