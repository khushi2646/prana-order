'use client';
// The "new catalogue product" form: state + rules (useProductEditor) and the fields themselves (ProductFields).
// Shared by the Add Product drawer and the full-page /products/new form.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, getPref, setPref, setProduct, useCategoryStyles, useProducts } from '@/lib/client';
import { CATEGORIES, CATEGORY_MAP, PRODUCT_STATUSES, buildQueueCode, prefixDesignNumber, sizeOptions } from '@/lib/catalog';
import { LOOK_SIZES, designNum, isTempCode, type LookSize, type Product, type ProductLite, type StoneLine } from '@/lib/domain';
import { Button, Chip, Combobox, Field, Input, Segmented, Select, Spinner, Textarea } from '@/components/kit';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ImageField, ProductSizeInput, StoneLinesEditor, cleanStoneLines, stoneTotals } from '@/components/domain';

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
 * - `lockedNumber` (legacy "from order" mode): the number comes from the order line and is used exactly as written (no typing, no category prefix).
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
  // A number taken from an order line is used exactly as written: no category prefix is added to it.
  const designNumber = (lockedNumber ?? typed ?? (base ? prefixDesignNumber(base, categoryCode) : '')).trim();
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

  /** T-numbers are placeholders used on orders; a catalogue design always has a real number. */
  const tempNumber = isTempCode(designNumber) || isTempCode(designNumber.replace(/^[A-Z]{3}-/i, ''));
  const problem = !designNumber ? (numberLoading ? 'Getting the next design number…' : 'Enter a design number.')
    : tempNumber ? `${designNumber} is a temporary order number. Give the design a real design number.`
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
    numberTyped: typed != null, locked: !!lockedNumber, duplicate, sameNumber, tempNumber, problem, dirty, saving, sizeNote, touched,
    tags: tagMap[draft.category] ?? [], round,
  };
}
export type ProductEditor = ReturnType<typeof useProductEditor>;

// ── Fields ────────────────────────────────────────────────────────────────────

// The toggle group has no item for an empty value, so "Not set" travels as 'none'.
const LOOK_OPTIONS: { value: LookSize | 'none'; label: string }[] = [{ value: 'none', label: 'Not set' }, ...LOOK_SIZES.map(v => ({ value: v, label: v }))];
const DISTINCT_OPTIONS = ['1', '2', '3', '4', '5'].map(v => ({ value: v, label: v }));
const GOLD = [['9kt', 'nineKt'], ['14kt', 'fourteenKt'], ['18kt', 'eighteenKt']] as const;

function Code({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      <span className="shrink-0 text-xs text-ink-3">{label}</span>
      <span className={cn('code truncate text-sm', value ? 'font-medium text-ink' : 'text-ink-3')} title={value || undefined}>{value || '—'}</span>
    </span>
  );
}

/**
 * The form itself, in the order people fill it from a CAD sheet: what it is, its size, gold, then the stone table.
 * On wide screens the pictures sit in a second column that stays in view while the left side is filled in.
 * `layout="page"` draws each part as a panel; `layout="drawer"` separates them with hairlines.
 * Keys: Enter or ⌘↵ saves (the surrounding form does that); ⌘⇧↵ calls `onSaveAnother`.
 */
export function ProductFields({ editor: ed, layout = 'drawer', autoFocus = true, onSaveAnother }: { editor: ProductEditor; layout?: 'drawer' | 'page'; autoFocus?: boolean; onSaveAnother?: () => void }) {
  const d = ed.draft;
  const page = layout === 'page';
  const styleOptions = useMemo(() => (CATEGORY_MAP[d.category]?.styles ?? []).map(s => ({ value: s.label, hint: s.code })), [d.category]);
  const totals = useMemo(() => stoneTotals(d.stoneLines), [d.stoneLines]);

  // After "Save and add another" the form starts again from the top, with the cursor back in the first field.
  const root = useRef<HTMLDivElement>(null);
  const category = useRef<HTMLSelectElement>(null);
  const round = useRef(ed.round);
  useEffect(() => {
    if (round.current === ed.round) return;
    round.current = ed.round;
    root.current?.scrollIntoView({ block: 'start' });
    category.current?.focus({ preventScroll: true });
  }, [ed.round]);

  // The reset link sits after the input on purpose: inside a <label>, a button placed before it would become the labelled control.
  const useNext = ed.numberTyped && !ed.locked
    ? <Button variant="ghost" size="xs" onClick={ed.resetNumber} icon={<RotateCcw className="size-3" />} className="ml-1 h-5 px-1 text-foreground">Use next number</Button> : null;
  const numberError = ed.duplicate
    ? <>{ed.designNumber} already exists in the catalogue. <Link href={`/products/${ed.duplicate._id}`} className="font-medium underline underline-offset-2">Open it</Link>{useNext}</>
    : ed.tempNumber ? <>{ed.designNumber} is a temporary order number, not a design number.{useNext}</>
    : ed.touched && !ed.designNumber && !ed.numberLoading ? <>Enter a design number.{useNext}</> : null;
  const numberHint = ed.sameNumber ? <><span className="text-warn">Number {designNum(ed.designNumber)} is already used by {ed.sameNumber.designNumber}.</span>{useNext}</>
    : ed.locked ? 'Taken from the order line, so it cannot be changed here.'
    : ed.numberError ? 'Could not get the next number. Type one in.'
    : ed.numberTyped ? <>Typed by hand.{useNext}</> : 'Next free number. Choosing a category adds its prefix.';

  const section = (title: string, children: ReactNode, note?: ReactNode) => page
    ? (
      <Card className="gap-0 overflow-visible rounded-lg border py-0 shadow-none ring-0">
        <CardHeader className="flex h-11 items-center justify-between gap-3 border-b px-4 [.border-b]:pb-0">
          <CardTitle className="text-sm font-semibold">{title}</CardTitle>{note && <span className="num truncate text-xs text-muted-foreground">{note}</span>}
        </CardHeader>
        <CardContent className="space-y-3.5 p-4">{children}</CardContent>
      </Card>
    ) : (
      <section>
        <div className="mb-3 flex items-baseline justify-between gap-3"><h3 className="text-sm font-semibold text-ink">{title}</h3>{note && <span className="num truncate text-xs text-ink-3">{note}</span>}</div>
        <div className="space-y-3.5">{children}</div>
      </section>
    );
  const gap = page ? 'space-y-4' : 'space-y-6';
  // The page has a sidebar next to it, so it needs a wider screen than the drawer before two columns fit.
  const columns = page ? 'xl:grid-cols-[minmax(0,1fr)_360px] gap-4' : 'lg:grid-cols-[minmax(0,1fr)_320px] gap-x-6 gap-y-6';

  return (
    <div ref={root} className={cn('scroll-mt-24', gap)}
      onKeyDown={e => {
        const el = e.target as HTMLElement;
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.shiftKey && onSaveAnother) { e.preventDefault(); e.stopPropagation(); onSaveAnother(); return; }
        // Enter inside a type-ahead box or the stone table must never save the whole form by accident (⌘↵ and the button do).
        if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && el.tagName === 'INPUT' && (el.getAttribute('role') === 'combobox' || el.closest('table'))) e.preventDefault();
      }}>
      <div className={cn('grid items-start', columns)}>
        <div className={cn('min-w-0', gap)}>
          {section('Design', <>
            <Field label="Design number" required error={numberError} hint={numberHint}>
              <Input size="lg" className="code text-md font-semibold md:text-md" value={ed.designNumber} readOnly={ed.locked} invalid={!!numberError} spellCheck={false} autoComplete="off"
                placeholder={ed.numberLoading ? 'Getting the next number…' : 'e.g. RNG-P0321'} suffix={ed.numberLoading ? <Spinner /> : undefined}
                onChange={e => ed.setNumber(e.target.value)} />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Category">
                <Select ref={category} autoFocus={autoFocus} value={d.category} onChange={e => ed.setCategory(e.target.value)} placeholder="Select category…"
                  options={CATEGORIES.map(c => ({ value: c, label: `${c} (${CATEGORY_MAP[c].code})` }))} />
              </Field>
              <Field label="Style" hint={d.category ? undefined : 'Choose a category first.'}>
                <Combobox value={d.style} onChange={ed.setStyle} options={styleOptions} allowCustom={false} disabled={!d.category} placeholder="Select style…" emptyText="No style matches" />
              </Field>
            </div>

            <div className="flex min-h-9 flex-wrap items-center gap-x-5 gap-y-1 rounded-md bg-sunken px-3 py-2" aria-label="Codes made from the design number, category and style">
              <Code label="Queue code" value={ed.queueCode} />
              <Code label="Category code" value={ed.categoryCode} />
              <Code label="Style code" value={ed.styleCode} />
            </div>

            {d.category && ed.tags.length > 0 && (
              <Field group label="Styles" hint="Pick every style that describes this design.">
                <div className="flex flex-wrap gap-1.5">
                  {ed.tags.map(s => <Chip key={s} active={d.styles.includes(s)} onClick={() => ed.set('styles', d.styles.includes(s) ? d.styles.filter(x => x !== s) : [...d.styles, s])}>{s}</Chip>)}
                </div>
              </Field>
            )}
          </>)}

          {section('Size and look', <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Size" hint={ed.sizeNote ? <span className="text-warn">{ed.sizeNote}</span> : undefined}>
                <ProductSizeInput category={d.category} style={d.style} value={d.size} onChange={ed.setSize} />
              </Field>
              <Field group label="Look size" hint="How big the piece looks when worn.">
                <Segmented value={d.lookSize || 'none'} onChange={v => ed.set('lookSize', v === 'none' ? '' : v)} options={LOOK_OPTIONS} />
              </Field>
            </div>
            <Field group label="Distinctiveness" hint="1 = everyday, 5 = one of a kind. Click the number again to clear it.">
              {/* The toggle group itself (not the kit's Segmented) because pressing the chosen number again clears it. */}
              <ToggleGroup type="single" variant="outline" spacing={0} aria-label="Distinctiveness" value={d.distinctiveness == null ? '' : String(d.distinctiveness)}
                onValueChange={v => ed.set('distinctiveness', v ? Number(v) : null)}>
                {DISTINCT_OPTIONS.map(o => <ToggleGroupItem key={o.value} value={o.value} className="px-2.5 text-sm text-ink-2 data-[state=on]:bg-muted data-[state=on]:text-foreground">{o.label}</ToggleGroupItem>)}
              </ToggleGroup>
            </Field>
          </>)}

          {section('Gold weight', (
            <div className="grid grid-cols-3 gap-3">
              {GOLD.map(([label, key]) => (
                <Field key={key} label={label}>
                  <Input type="number" min={0} step={0.001} inputMode="decimal" className="num" placeholder="—" suffix="g" value={d[key]} onChange={e => ed.set(key, e.target.value)} />
                </Field>
              ))}
            </div>
          ))}
        </div>

        {/* Pictures: beside the fields on wide screens, and they stay put while the left side scrolls. */}
        <div className={cn('min-w-0', page ? 'xl:sticky xl:top-[68px]' : 'lg:sticky lg:top-0')}>
          {section('Images', <>
            <Field group label="CAD image">
              <ImageField value={d.cadImageUrl} onChange={v => ed.set('cadImageUrl', v)} allowUpload={false} aspect="aspect-[4/3]" hint="Google Drive sharing must be “Anyone with the link”." />
            </Field>
            <Field group label="Reference image">
              <ImageField value={d.referenceImageUrl} onChange={v => ed.set('referenceImageUrl', v)} aspect="aspect-[16/9]" hint="Upload a photo or paste a link." />
            </Field>
          </>)}
        </div>
      </div>

      {!page && <Separator />}
      {section('Stone lines', (
        <div>
          <StoneLinesEditor value={d.stoneLines} onChange={v => ed.set('stoneLines', v)} />
          <p className="mt-2 text-xs text-ink-3">Weight fills in from the diamond gauge as soon as shape, size and pieces are in. Sizes are saved as 1.20 or 5.00X3.00.</p>
        </div>
      ), d.stoneLines.length ? [totals.dP ? `${totals.dP} diamonds` : '', totals.cP ? `${totals.cP} colour stones` : ''].filter(Boolean).join(' · ') : 'Optional')}

      {!page && <Separator />}
      {section('Production', <>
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
      </>)}
    </div>
  );
}
