'use client';
import { useRouter } from 'next/navigation';
import { Button, Drawer, ErrorNote, Kbd, confirm, toast } from '@/components/ui';
import { ProductFields, useProductEditor, type ProductDraft } from './ProductFields';

/**
 * Add a product to the catalogue. Mount it only while it is open (give it a `key` to start from a clean form).
 * `initial` pre-fills the form (used by "Duplicate"); `copyOf` is the design number it was copied from.
 */
export default function AddProductDrawer({ onClose, initial, copyOf }: { onClose: () => void; initial?: Partial<ProductDraft>; copyOf?: string }) {
  const router = useRouter();
  const ed = useProductEditor({ initial });

  const close = async () => {
    if (ed.saving) return;
    if (ed.dirty && !(await confirm({ title: 'Discard this product?', message: 'What you have typed will be lost.', confirmLabel: 'Discard', cancelLabel: 'Keep editing', danger: true }))) return;
    onClose();
  };
  const save = async (another: boolean) => {
    if (ed.saving) return;
    try {
      const saved = await ed.save();
      toast.success(`${saved.designNumber} added to the catalogue`, { label: 'Open', onClick: () => router.push(`/products/${saved._id}`) });
      if (another) ed.startAnother(); else onClose();
    } catch (e) { toast.error(e); }
  };

  return (
    <Drawer open onClose={() => void close()} width="lg" onSubmit={() => void save(false)}
      title={copyOf ? 'Duplicate product' : 'Add product'}
      subtitle={copyOf ? `Copied from ${copyOf}. It gets its own design number.` : 'Only the design number is required.'}
      footer={<>
        <span className="mr-auto hidden items-center gap-1 text-xs text-ink-3 md:flex"><Kbd>⌘</Kbd><Kbd>↵</Kbd> to save</span>
        <Button className="hidden sm:inline-flex" onClick={() => void close()}>Cancel</Button>
        <Button disabled={ed.saving || ed.numberLoading} onClick={() => void save(true)}>Save and add another</Button>
        <Button type="submit" variant="primary" loading={ed.saving} disabled={ed.numberLoading}>Add product</Button>
      </>}>
      {ed.touched && ed.problem && <ErrorNote className="mb-4">{ed.problem}</ErrorNote>}
      <ProductFields editor={ed} />
    </Drawer>
  );
}
