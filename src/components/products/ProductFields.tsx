'use client';
// The "new catalogue product" form: state + rules (useProductEditor) and the fields themselves (ProductFields).
// Shared by the Add Product drawer and the full-page /products/new form.
import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, getPref, setPref, setProduct, useCategoryStyles, useProducts } from '@/lib/client';
import { CATEGORIES, CATEGORY_MAP, PRODUCT_STATUSES, buildQueueCode, prefixDesignNumber, sizeOptions } from '@/lib/catalog';
import { LOOK_SIZES, designNum, type LookSize, type Product, type ProductLite, type StoneLine } from '@/lib/domain';
import { Card, Chip, Combobox, Field, Input, Segmented, Select, Spinner, Textarea } from '@/components/ui';
import { ImageField, ProductSizeInput, StoneLinesEditor, cleanStoneLines } from '@/components/domain';

// ── Draft ─────────────────────────────────────────────────────────────────────

export interface ProductDraft {
  category: string; style: string; size: string; lookSize: LookSize | '';
  cadImageUrl: string; referenceImageUrl: string;
  nineKt: string; fourteenKt: string; eighteenKt: string;
  rhodiumInstruction: string; status: string; remarks: string;
  styles: string[]; distinctiveness: number | null;
  stoneLines: StoneLine[];
}

export const emptyDraft = (): ProductDraft => ({
  category: '', style: '', size: '', lookSize: '', cadImageUrl: '', referenceImageUrl: '',
  nineKt: '', fourteenKt: '', eighteenKt: '', rhodiumInstruction: '', status: 'Pending', remarks: '',
  styles: [], distinctiveness: null, stoneLines: [],
});

/** Pre-fill for "Duplicate": everything except the design number; the copy starts as Pending. */
export function draftFromProduct(p: Product): Partial<ProductDraft> {
  const g = (n?: number) => (n == null ? '' : String(n));
  return {
    category: p.category ?? '', style: p.style ?? '', size: p.size ?? '', lookSize: p.lookSize ?? '',
    cadImageUrl: p.cadImageUrl ?? '', referenceImageUrl: p.referenceImageUrl ?? '',
    nineKt: g(p.goldWeights?.nineKt), fourteenKt: g(p.goldWeights?.fourteenKt), eighteenKt: g(p.goldWeights?.eighteenKt),
    rhodiumInstruction: p.rhodiumInstruction ?? '', status: 'Pending', remarks: p.remarks ?? '',
    styles: [...(p.styles ?? [])], distinctiveness: p.distinctiveness ?? null,
    stoneLines: (p.stoneLines ?? []).map(l => ({ ...l, _id: undefined })),
  };
}

const codeOf = (category: string) => CATEGORY_MAP[category]?.code ?? '';
const styleCodeOf = (category: string, style: string) => CATEGORY_MAP[category]?.styles.find(s => s.label === style)?.code ?? '';
const grams = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? n : undefined; };

/** A size survives a category / style change when it is still a valid choice in the new list. */
function carrySize(size: string, from: { category: string; style: string }, to: { category: string; style: string }): string {
  if (!size) return '';
  const next = sizeOptions(to.category, to.style);
  if (next) return next.includes(size) ? size : '';
  return sizeOptions(from.category, from.style) ? '' : size; // free text stays free text; a list value does not become free text
}

// ── Editor ────────────────────────────────────────────────────────────────────

/**
 * Form state for a new product.
 * - The design number fills itself in with the next free number and follows the category prefix until it is typed over.
 * - `lockedNumber` (legacy "from order" mode): the number comes from the order line and cannot be typed, only prefixed.
 */
export function useProductEditor({ initial, lockedNumber }: { initial?: Partial<ProductDraft>; lockedNumber?: string } = {}) {
  const { data: products, byCode } = useProducts();
  const { styles: tagMap } = useCategoryStyles();
  const [draft, setDraft] = useState<ProductDraft>(() => ({
    ...emptyDraft(), category: getPref('product-last-category', ''), status: getPref('product-last-status', 'Pending'), ...initial,
  }));
  const [typed, setTyped] = useState<string | null>(null); // null = follow the automatic number
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sizeNote, setSizeNote] = useState('');
  const [touched, setTouched] = useState(false);
  // A fresh cache key per form (and per "add another") so a number used earlier is never shown again.
  const [instance] = useState(() => crypto.randomUUID());
  const [round, setRound] = useState(0);
  const next = useSWR<{ nextNumber: string }>(lockedNumber ? null : ['/api/products/next-number', instance, round],
    () => api<{ nextNumber: string }>('/api/products/next-number'),
    { keepPreviousData: false, revalidateOnFocus: false, revalidateOnReconnect: false, revalidateIfStale: false });

  const categoryCode = codeOf(draft.category);
  const styleCode = styleCodeOf(draft.category, draft.style);
  const base = lockedNumber ?? next.data?.nextNumber ?? '';
  const numberLoading = !lockedNumber && typed == null && !next.data && !next.error;
  const designNumber = (typed ?? (base ? prefixDesignNumber(base, categoryCode) : '')).trim();
  const queueCode = buildQueueCode(designNumber, categoryCode, styleCode);

  const duplicate = designNumber ? byCode.get(designNumber) : undefined;
  /** Same P-number under another category prefix: allowed, but worth a warning. */
  const sameNumber = useMemo<ProductLite | undefined>(() => {
    const n = designNum(designNumber);
    if (n < 0 || duplicate) return undefined;
    return (products ?? []).find(p => p.designNumber !== designNumber && designNum(p.designNumber) === n);
  }, [products, designNumber, duplicate]);

  const set = <K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) => {
    setDirty(true); setDraft(d => ({ ...d, [key]: value }));
  };

  const move = (category: string, style: string) => {
    const size = carrySize(draft.size, draft, { category, style });
    setSizeNote(draft.size && !size ? `Size ${draft.size} does not apply to ${style ? `${style} ${category.toLowerCase()}` : category || 'this category'}, so it was cleared.` : '');
    const tags = tagMap[category] ?? [];
    setDirty(true);
    setDraft(d => ({ ...d, category, style, size, styles: category === d.category ? d.styles : d.styles.filter(s => tags.includes(s)) }));
  };
  const setCategory = (category: string) => {
    const keepStyle = !!category && CATEGORY_MAP[category]?.styles.some(s => s.label === draft.style);
    move(category, keepStyle ? draft.style : '');
    if (typed != null) setTyped(prefixDesignNumber(typed, codeOf(category)));
  };
  const setStyle = (style: string) => move(draft.category, style);
  const setSize = (size: string) => { setSizeNote(''); set('size', size); };
  const setNumber = (v: string) => { setDirty(true); setTyped(v.toUpperCase()); };
  const resetNumber = () => setTyped(null);

  const problem = !designNumber ? (numberLoading ? 'Getting the next design number…' : 'Enter a design number.')
    : duplicate ? `${designNumber} already exists in the catalogue.` : null;

  /** Saves the product, puts it in the cache and remembers the category / status for next time. Throws on failure. */
  const save = async (): Promise<Product> => {
    setTouched(true);
    if (problem) throw new Error(problem);
    setSaving(true);
    try {
      const goldWeights = { nineKt: grams(draft.nineKt), fourteenKt: grams(draft.fourteenKt), eighteenKt: grams(draft.eighteenKt) };
      const saved = await api<Product>('/api/products', { method: 'POST', body: {
        designNumber,
        category: draft.category || undefined, categoryCode: categoryCode || undefined,
        style: draft.style || undefined, styleCode: styleCode || undefined, queueCode: queueCode || undefined,
        size: draft.size.trim() || undefined, lookSize: draft.lookSize || null,
        cadImageUrl: draft.cadImageUrl.trim() || undefined, referenceImageUrl: draft.referenceImageUrl.trim() || undefined,
        goldWeights, rhodiumInstruction: draft.rhodiumInstruction.trim() || undefined,
        status: draft.status, remarks: draft.remarks.trim() || undefined,
        styles: draft.styles, distinctiveness: draft.distinctiveness,
        stoneLines: cleanStoneLines(draft.stoneLines),
      } });
      setProduct(saved);
      setPref('product-last-category', draft.category); setPref('product-last-status', draft.status);
      setDirty(false);
      return saved;
    } finally { setSaving(false); }
  };

  /** "Save and add another": keep category, style and status, clear the rest and fetch the next number. */
  const startAnother = () => {
    setDraft(d => ({ ...emptyDraft(), category: d.category, style: d.style, status: d.status }));
    setTyped(null); setDirty(false); setTouched(false); setSizeNote(''); setRound(r => r + 1);
  };

  return {
    draft, set, setCategory, setStyle, setSize, setNumber, resetNumber, save, startAnother,
    designNumber, categoryCode, styleCode, queueCode, numberLoading, numberError: !lockedNumber && typed == null && !!next.error,
    numberTyped: typed != null, locked: !!lockedNumber, duplicate, sameNumber, problem, dirty, saving, sizeNote, touched,
    tags: tagMap[draft.category] ?? [],
  };
}
export type ProductEditor = ReturnType<typeof useProductEditor>;

// ── Fields ────────────────────────────────────────────────────────────────────

/** Label + content for groups of buttons / composite fields (a wrapping <label> would hijack their clicks). */
function Group({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
    </div>
  );
}

function CodeCell({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={cn('min-w-0', wide && 'col-span-2 sm:col-span-1')}>
      <p className="eyebrow">{label}</p>
      <p className={cn('code mt-0.5 truncate text-base', value ? 'text-ink' : 'text-ink-3')} title={value || undefined}>{value || '—'}</p>
    </div>
  );
}

const LOOK_OPTIONS: { value: LookSize | ''; label: string }[] = [{ value: '', label: 'Not set' }, ...LOOK_SIZES.map(v => ({ value: v, label: v }))];
const DISTINCT_OPTIONS = ['1', '2', '3', '4', '5'].map(v => ({ value: v, label: v }));

export function ProductFields({ editor: ed, layout = 'drawer', autoFocus = true }: { editor: ProductEditor; layout?: 'drawer' | 'page'; autoFocus?: boolean }) {
  const d = ed.draft;
  const styleOptions = useMemo(() => (CATEGORY_MAP[d.category]?.styles ?? []).map(s => ({ value: s.label, hint: s.code })), [d.category]);
  // The reset link sits after the input on purpose: inside a <label>, a button placed before it would become the labelled control.
  const useNext = ed.numberTyped && !ed.locked
    ? <button type="button" onClick={ed.resetNumber} className="ml-1 inline-flex items-center gap-1 font-medium text-brand hover:underline"><RotateCcw className="h-3 w-3" />Use next number</button> : null;
  const numberError = ed.duplicate
    ? <>{ed.designNumber} already exists in the catalogue. <Link href={`/products/${ed.duplicate._id}`} className="font-medium underline underline-offset-2">Open it</Link>{useNext}</>
    : ed.touched && !ed.designNumber && !ed.numberLoading ? <>Enter a design number.{useNext}</> : null;
  const numberHint = ed.sameNumber ? <><span className="text-warn">Number {designNum(ed.designNumber)} is already used by {ed.sameNumber.designNumber}.</span>{useNext}</>
    : ed.locked ? 'Taken from the order line. Choosing a category adds its prefix.'
    : ed.numberError ? 'Could not get the next number. Type one in.'
    : ed.numberTyped ? <>Typed by hand.{useNext}</> : 'Next free number. Choosing a category adds its prefix.';

  const section = ({ title, children }: { title: string; children: ReactNode }) => layout === 'page'
    ? <Card><h2 className="mb-3 text-md font-semibold text-ink">{title}</h2><div className="space-y-3.5">{children}</div></Card>
    : <section className="border-t border-line pt-4 first:border-t-0 first:pt-0"><h3 className="eyebrow mb-3">{title}</h3><div className="space-y-3.5">{children}</div></section>;

  return (
    <div className={layout === 'page' ? 'space-y-4' : 'space-y-5'}
      // Enter inside a type-ahead box or the stone table must never save the whole form by accident (⌘↵ and the button do).
      onKeyDown={e => {
        const el = e.target as HTMLElement;
        if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && el.tagName === 'INPUT' && (el.getAttribute('role') === 'combobox' || el.closest('table'))) e.preventDefault();
      }}>
      {section({ title: 'Identity', children: <>
        <Field label="Design number" required error={numberError} hint={numberHint}>
          <Input className="code" value={ed.designNumber} readOnly={ed.locked} invalid={!!numberError} spellCheck={false} autoComplete="off"
            placeholder={ed.numberLoading ? 'Getting the next number…' : 'e.g. RNG-P0321'} suffix={ed.numberLoading ? <Spinner /> : undefined}
            onChange={e => ed.setNumber(e.target.value)} />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category">
            <Select autoFocus={autoFocus} value={d.category} onChange={e => ed.setCategory(e.target.value)} placeholder="Select category…"
              options={CATEGORIES.map(c => ({ value: c, label: `${c} (${CATEGORY_MAP[c].code})` }))} />
          </Field>
          <Field label="Style" hint={d.category ? undefined : 'Choose a category first.'}>
            <Combobox value={d.style} onChange={ed.setStyle} options={styleOptions} allowCustom={false} disabled={!d.category} placeholder="Select style…" emptyText="No style matches" />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-md bg-sunken px-3 py-2.5 sm:grid-cols-[auto_auto_1fr]">
          <CodeCell label="Category code" value={ed.categoryCode} />
          <CodeCell label="Style code" value={ed.styleCode} />
          <CodeCell label="Queue code" value={ed.queueCode} wide />
        </div>

        {d.category && ed.tags.length > 0 && (
          <Group label="Styles" hint="Pick every style that describes this design.">
            <div className="flex flex-wrap gap-1.5">
              {ed.tags.map(s => <Chip key={s} active={d.styles.includes(s)} onClick={() => ed.set('styles', d.styles.includes(s) ? d.styles.filter(x => x !== s) : [...d.styles, s])}>{s}</Chip>)}
            </div>
          </Group>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Size" hint={ed.sizeNote ? <span className="text-warn">{ed.sizeNote}</span> : undefined}>
            <ProductSizeInput category={d.category} style={d.style} value={d.size} onChange={ed.setSize} />
          </Field>
          <Group label="Look size" hint="How big the piece looks when worn.">
            <Segmented value={d.lookSize} onChange={v => ed.set('lookSize', v)} options={LOOK_OPTIONS} />
          </Group>
        </div>

        <Group label="Distinctiveness" hint="1 = everyday, 5 = one of a kind. Click the number again to clear it.">
          <Segmented value={d.distinctiveness == null ? '' : String(d.distinctiveness)} options={DISTINCT_OPTIONS}
            onChange={v => ed.set('distinctiveness', Number(v) === d.distinctiveness ? null : Number(v))} />
        </Group>
      </> })}

      {section({ title: 'Images', children: (
        <div className="grid gap-4 sm:grid-cols-2">
          <Group label="CAD image">
            <ImageField value={d.cadImageUrl} onChange={v => ed.set('cadImageUrl', v)} allowUpload={false} aspect="aspect-[16/10]" hint="Google Drive sharing must be “Anyone with the link”." />
          </Group>
          <Group label="Reference image">
            <ImageField value={d.referenceImageUrl} onChange={v => ed.set('referenceImageUrl', v)} aspect="aspect-[16/10]" hint="Upload a photo or paste a link." />
          </Group>
        </div>
      ) })}

      {section({ title: 'Gold weight', children: (
        <div className="grid grid-cols-3 gap-3">
          {([['9kt', 'nineKt'], ['14kt', 'fourteenKt'], ['18kt', 'eighteenKt']] as const).map(([label, key]) => (
            <Field key={key} label={label}>
              <Input type="number" min={0} step={0.001} inputMode="decimal" className="num" placeholder="—" suffix="g" value={d[key]} onChange={e => ed.set(key, e.target.value)} />
            </Field>
          ))}
        </div>
      ) })}

      {section({ title: 'Stone lines', children: (
        <div>
          <StoneLinesEditor value={d.stoneLines} onChange={v => ed.set('stoneLines', v)} />
          <p className="mt-2 text-xs text-ink-3">Weight fills in from the diamond gauge as soon as shape, size and pieces are in. Sizes are saved as 1.20 or 5.00X3.00.</p>
        </div>
      ) })}

      {section({ title: 'Production', children: <>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Rhodium instruction">
            <Input value={d.rhodiumInstruction} placeholder="e.g. Full rhodium, no rhodium, partial" onChange={e => ed.set('rhodiumInstruction', e.target.value)} />
          </Field>
          <Field label="Status">
            <Select value={d.status} onChange={e => ed.set('status', e.target.value)} options={[...PRODUCT_STATUSES]} />
          </Field>
        </div>
        <Field label="Remarks">
          <Textarea value={d.remarks} placeholder="Any notes or comments…" onChange={e => ed.set('remarks', e.target.value)} />
        </Field>
      </> })}
    </div>
  );
}
