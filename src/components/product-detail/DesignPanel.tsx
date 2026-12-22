'use client';
import { useMemo } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useProducts } from '@/lib/client';
import { CATEGORIES, CATEGORY_MAP, PRODUCT_STATUSES, buildQueueCode, prefixDesignNumber } from '@/lib/catalog';
import { LOOK_SIZES, STATUS_TONE, fmtDate, timeAgo, type LookSize, type Product } from '@/lib/domain';
import { Button, IconButton, Menu, Select, toast, toneClass, toneDot } from '@/components/kit';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useSavedTick, type ProductEditor, type ProductPatch } from './editor';
import { CopyButton, Editable, Panel, QUIET, Row, SavedTick } from './fields';
import { StylesField } from './StylesField';

/** Status as a coloured button that opens the list of statuses. One click to open, one to choose. */
export function StatusControl({ status, onChange, disabled, block }: { status: string; onChange: (s: string) => void; disabled?: boolean; block?: boolean }) {
  const current = status || 'Pending';
  return (
    <Menu align="end" className={block ? 'min-w-0 flex-1' : undefined} items={PRODUCT_STATUSES.map(s => ({
      label: s, active: s === current, onSelect: () => { if (s !== current) onChange(s); },
      icon: <span className={cn('ml-1 h-2 w-2 rounded-full', toneDot(STATUS_TONE[s] ?? 'neutral'))} />,
    }))}
      trigger={toggle => (
        <Button variant="ghost" onClick={toggle} disabled={disabled} title="Change status" aria-label={`Status: ${current}. Change status`}
          className={cn('p-0 hover:bg-transparent hover:opacity-85 aria-expanded:bg-transparent dark:hover:bg-transparent', block && 'w-full')}>
          <span className={cn('flex h-full w-full items-center justify-between gap-1.5 rounded-[inherit] px-2.5', toneClass(STATUS_TONE[current] ?? 'neutral'))}>
            <span className="flex min-w-0 items-center gap-1.5"><span className={cn('size-2 shrink-0 rounded-full', toneDot(STATUS_TONE[current] ?? 'neutral'))} /><span className="truncate">{current}</span></span>
            <ChevronDown className="size-3.5 shrink-0 opacity-70" />
          </span>
        </Button>
      )} />
  );
}

/** Look size as a segmented control; clicking the chosen size again (or the ×) clears it. */
export function LookSizeControl({ value, onChange, short }: { value?: LookSize | null; onChange: (v: LookSize | null) => void; short?: boolean }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      <ToggleGroup type="single" variant="outline" spacing={0} value={value ?? ''} onValueChange={v => onChange((v as LookSize) || null)} aria-label="Look size" className="shrink-0">
        {LOOK_SIZES.map(s => (
          <ToggleGroupItem key={s} value={s} aria-label={s} title={short ? s : undefined} className="px-2.5 text-sm text-ink-2 aria-checked:bg-muted aria-checked:text-foreground data-[state=on]:text-foreground">{short ? s[0] : s}</ToggleGroupItem>
        ))}
      </ToggleGroup>
      {value && !short && <IconButton size="xs" label="Clear look size" className="text-ink-3" onClick={() => onChange(null)}><X className="size-3.5" /></IconButton>}
    </span>
  );
}

const DIST_WORD: Record<number, string> = { 1: 'Everyday', 2: 'Familiar', 3: 'Distinct', 4: 'Rare', 5: 'One of a kind' };

/** What the design is: the same for every version. Sits under the picture. */
export function DesignPanel({ product, editor, usage }: { product: Product; editor: ProductEditor; usage?: React.ReactNode }) {
  const { byCode } = useProducts();
  const [catSaved, trackCat] = useSavedTick();
  const [styleSaved, trackStyle] = useSavedTick();
  const [distSaved, trackDist] = useSavedTick();

  const category = product.category ?? '';
  const categories = useMemo(() => (category && !CATEGORIES.includes(category) ? [category, ...CATEGORIES] : CATEGORIES).map(c => ({ value: c, label: CATEGORY_MAP[c] ? `${c} · ${CATEGORY_MAP[c].code}` : c })), [category]);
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
    <Panel title="Design" note="same for every version">
      <div className="py-1.5">
        <Row label="Category">
          <div className={cn('relative -mx-2', QUIET)}>
            <Select aria-label="Category" value={category} onChange={e => changeCategory(e.target.value)} options={categories} placeholder="No category" className="[&_:is([data-slot=input],[data-slot=native-select])]:pl-2!" />
            <SavedTick show={catSaved} className="right-7" />
          </div>
        </Row>
        <Row label="Style">
          <div className={cn('relative -mx-2', QUIET)}>
            <Select aria-label="Style" value={product.style ?? ''} onChange={e => changeStyle(e.target.value)} options={styleOptions} placeholder={!category ? 'Choose a category first' : styleOptions.length ? 'No style' : '—'} disabled={!styleOptions.length} className="[&_:is([data-slot=input],[data-slot=native-select])]:pl-2!" />
            <SavedTick show={styleSaved} className="right-7" />
          </div>
        </Row>
        <Row label="Queue code">
          <div className="flex items-center gap-1">
            <Editable label="Queue code" mono className="min-w-0 flex-1" value={product.queueCode ?? ''} placeholder="Not set" onSave={v => editor.update({ queueCode: v })} />
            {product.queueCode && <CopyButton text={product.queueCode} label="Copy queue code" />}
          </div>
        </Row>
        <Row label="Distinctiveness">
          <div className="relative flex h-8 items-center gap-2">
            <ToggleGroup type="single" spacing={0.5} value={dist != null ? String(dist) : ''} aria-label="Distinctiveness, 1 everyday to 5 one of a kind"
              onValueChange={v => { trackDist(editor.update({ distinctiveness: v ? Number(v) : null })).catch(() => {}); }}>
              {[1, 2, 3, 4, 5].map(n => (
                <ToggleGroupItem key={n} value={String(n)} aria-label={`Distinctiveness ${n}`} title={`${n} · ${DIST_WORD[n]}`}
                  className={cn('num h-6 w-7 min-w-0 rounded-sm px-0 text-xs',
                    dist != null && n <= dist ? 'bg-brand text-brand-on hover:bg-brand hover:text-brand-on data-[state=on]:bg-brand' : 'bg-sunken text-ink-3 hover:bg-line hover:text-ink', dist != null && n < dist && 'opacity-45')}>
                  {n}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <span className="truncate text-xs text-ink-3">{dist != null ? DIST_WORD[dist] : 'Not rated'}</span>
            <SavedTick show={distSaved} />
          </div>
        </Row>
        <Row label="Style tags" top>
          <StylesField product={product} editor={editor} />
        </Row>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-4 py-2 text-xs text-ink-3">
        {usage}
        <span className="ml-auto whitespace-nowrap" title={`Last changed ${fmtDate(product.updatedAt)}`}>Added {fmtDate(product.createdAt)} · changed {timeAgo(product.updatedAt)}</span>
      </div>
    </Panel>
  );
}
