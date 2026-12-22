'use client';
import { useMemo } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useProducts } from '@/lib/client';
import { CATEGORIES, CATEGORY_MAP, buildQueueCode, prefixDesignNumber } from '@/lib/catalog';
import { LOOK_SIZES, type LookSize, type Product } from '@/lib/domain';
import { Card, SectionTitle, Segmented, Select, toast } from '@/components/ui';
import { useSavedTick, type ProductEditor, type ProductPatch } from './editor';
import { CopyButton, FieldBox, TextField } from './fields';
import { StylesField } from './StylesField';

/** Look size as a segmented control; clicking the chosen size again (or the ×) clears it. */
export function LookSizeControl({ value, onChange, size = 'md' }: { value?: LookSize | null; onChange: (v: LookSize | null) => void; size?: 'sm' | 'md' }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Segmented<LookSize | ''> size={size} value={value ?? ''} onChange={v => onChange(v === '' || v === value ? null : v)} options={LOOK_SIZES.map(s => ({ value: s, label: s }))} />
      {value && (
        <button type="button" title="Clear look size" aria-label="Clear look size" onClick={() => onChange(null)} className="flex h-6 w-6 items-center justify-center rounded text-ink-3 hover:bg-sunken hover:text-ink">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </span>
  );
}

/** Design-level details: the same for every version of the product. */
export function DetailsCard({ product, editor }: { product: Product; editor: ProductEditor }) {
  const { byCode } = useProducts();
  const [catSaved, trackCat] = useSavedTick();
  const [styleSaved, trackStyle] = useSavedTick();
  const [lookSaved, trackLook] = useSavedTick();
  const [distSaved, trackDist] = useSavedTick();

  const category = product.category ?? '';
  const categories = useMemo(() => (category && !CATEGORIES.includes(category) ? [category, ...CATEGORIES] : CATEGORIES), [category]);
  const styleOptions = useMemo(() => {
    const known = (CATEGORY_MAP[category]?.styles ?? []).map(s => ({ value: s.label, label: `${s.label} · ${s.code}` }));
    return product.style && !known.some(o => o.value === product.style) ? [{ value: product.style, label: product.style }, ...known] : known;
  }, [category, product.style]);

  const changeCategory = (next: string) => {
    if (next === category) return;
    const code = CATEGORY_MAP[next]?.code ?? '';
    const patch: ProductPatch = { category: next || null, categoryCode: code || null, style: null, styleCode: null };
    if (code) {
      // The design number carries the category prefix: "P0217" in Rings is "RNG-P0217".
      const designNumber = prefixDesignNumber(product.designNumber, code);
      const clash = byCode.get(designNumber);
      if (clash && clash._id !== product._id) { toast.error(`${designNumber} already exists, so the category cannot be changed. Rename one of the two first.`); return; }
      patch.designNumber = designNumber;
      patch.queueCode = buildQueueCode(designNumber, code, '');
      if (designNumber !== product.designNumber) toast.info(`Design number is now ${designNumber}`);
    }
    trackCat(editor.update(patch)).catch(() => {});
  };

  const changeStyle = (next: string) => {
    if (next === (product.style ?? '')) return;
    const code = CATEGORY_MAP[category]?.styles.find(s => s.label === next)?.code ?? '';
    const patch: ProductPatch = { style: next || null, styleCode: code || null };
    if (product.categoryCode) patch.queueCode = buildQueueCode(product.designNumber, product.categoryCode, code);
    trackStyle(editor.update(patch)).catch(() => {});
  };

  const dist = product.distinctiveness ?? null;

  return (
    <Card>
      <SectionTitle>Design</SectionTitle>
      <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-6">
        <FieldBox label="Category" saved={catSaved} className="sm:col-span-3">
          <Select value={category} onChange={e => changeCategory(e.target.value)} options={categories} placeholder="No category" />
        </FieldBox>
        <FieldBox label="Style" saved={styleSaved} className="sm:col-span-3" hint={!category ? 'Choose a category first.' : undefined}>
          <Select value={product.style ?? ''} onChange={e => changeStyle(e.target.value)} options={styleOptions} placeholder={styleOptions.length ? 'No style' : '—'} disabled={!styleOptions.length} />
        </FieldBox>

        <TextField label="Queue code" mono className="sm:col-span-2 xl:col-span-3" value={product.queueCode ?? ''} placeholder="Design number, category and style code"
          onSave={v => editor.update({ queueCode: v })}
          action={product.queueCode ? <CopyButton text={product.queueCode} label="Copy queue code" className="-my-1" /> : undefined} />

        {/* On wide screens the look size sits in the page header next to the status. */}
        <FieldBox label="Look size" saved={lookSaved} className="sm:col-span-2 xl:hidden">
          <div className="flex h-9 items-center"><LookSizeControl value={product.lookSize} onChange={v => { trackLook(editor.update({ lookSize: v })).catch(() => {}); }} /></div>
        </FieldBox>

        <FieldBox label={<>Distinctiveness <span className="font-normal text-ink-3">· 1 everyday, 5 one of a kind</span></>} saved={distSaved} className="sm:col-span-2 xl:col-span-3">
          <div className="flex h-9 items-center gap-1.5">
            {[1, 2, 3, 4, 5].map(n => (
              <button key={n} type="button" aria-pressed={dist === n} aria-label={`Distinctiveness ${n}`}
                onClick={() => { trackDist(editor.update({ distinctiveness: dist === n ? null : n })).catch(() => {}); }}
                className={cn('num flex h-8 w-8 items-center justify-center rounded-full border text-sm font-semibold transition-colors',
                  dist === n ? 'border-brand bg-brand text-brand-on' : dist != null && n < dist ? 'border-brand/40 bg-brand-soft text-brand' : 'border-line-strong text-ink-2 hover:border-ink-3 hover:text-ink')}>
                {n}
              </button>
            ))}
          </div>
        </FieldBox>

        <div className="sm:col-span-6"><StylesField product={product} editor={editor} /></div>
      </div>
    </Card>
  );
}
