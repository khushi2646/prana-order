'use client';
import { useRouter } from 'next/navigation';
import { Button, Drawer, ErrorNote, Kbd, confirm, toast } from '@/components/kit';
import { ProductFields, useProductEditor, type ProductDraft } from './ProductFields';
import type { OrderLink } from './fromOrder';

/**
 * Add a product to the catalogue. Mount it only while it is open (give it a `key` to start from a clean form).
 * `initial` pre-fills the form (used by "Duplicate"); `copyOf` is the design number it was copied from.
 * `order` (from `useOrderLink`, once it is ready): the design is being created for a line on an order, which is linked after saving.
 */
export default function AddProductDrawer({ onClose, initial, copyOf, order }: { onClose: () => void; initial?: Partial<ProductDraft>; copyOf?: string; order?: OrderLink }) {
  const router = useRouter();
  const ed = useProductEditor({ initial: order?.initial ?? initial, lockedNumber: order?.lockedNumber });

  const close = async () => {
    if (ed.saving) return;
    if (ed.dirty && !(await confirm({ title: 'Discard this product?', message: 'What you have typed will be lost.', confirmLabel: 'Discard', cancelLabel: 'Keep editing', danger: true }))) return;
    onClose();
  };
  const save = async (another: boolean) => {
    if (ed.saving || ed.numberLoading) return;
    try {
      const saved = await ed.save();
      if (order) {
        // The product is saved either way; linking the order line is a second step that can fail on its own.
        try { await order.link(saved); }
        catch { toast.error(`${saved.designNumber} was saved, but it could not be linked to the order. Link it from the order page.`); }
      }
      toast.success(`${saved.designNumber} added to the catalogue`, { label: 'Open', onClick: () => router.push(`/products/${saved._id}`) });
      if (order) router.push(order.orderHref);
      else if (another) ed.startAnother(); else onClose();
    } catch (e) { toast.error(e); }
  };

  return (
    <Drawer open onClose={() => void close()} width="xl" onSubmit={() => void save(false)}
      title={copyOf ? 'Duplicate product' : 'Add product'}
      subtitle={order ? 'Adding to the catalogue from an order.' : copyOf ? `Copied from ${copyOf}. It gets its own design number.` : 'Only the design number is required.'}
      footer={<>
        <span className="mr-auto hidden items-center gap-1 text-xs text-ink-3 md:flex"><Kbd>⌘</Kbd><Kbd>↵</Kbd> save<span className={order ? 'hidden' : 'ml-2 hidden items-center gap-1 lg:flex'}><Kbd>⌘</Kbd><Kbd>⇧</Kbd><Kbd>↵</Kbd> save and add another</span></span>
        <Button className="hidden sm:inline-flex" onClick={() => void close()}>Cancel</Button>
        {!order && <Button disabled={ed.saving || ed.numberLoading} onClick={() => void save(true)}>Save and add another</Button>}
        <Button type="submit" variant="primary" loading={ed.saving} disabled={ed.numberLoading}>Add product</Button>
      </>}>
      {ed.touched && ed.problem && <ErrorNote className="mb-4">{ed.problem}</ErrorNote>}
      {order?.note}
      <ProductFields editor={ed} onSaveAnother={order ? undefined : () => void save(true)} />
    </Drawer>
  );
}
