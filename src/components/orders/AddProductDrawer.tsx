'use client';
// Add a product to an order, or edit a line that is already on it.
// Three paths: pick an existing catalogue product (then one of its versions), add a new piece that has no design yet
// (the server gives it a temporary T-number), or record a vendor piece.
// The order area never creates a catalogue product and never allots or accepts a P-number.
import { useEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, Check, Minus, PencilRuler, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, getPref, setPref, setProduct, useGauge, useLedger, useProduct, useProducts } from '@/lib/client';
import { GOLD_CARATS, GOLD_COLOURS } from '@/lib/catalog';
import { canonSize, fmtCt, fmtG, fmtNum, lookupGaugeBySize, plural, stockKey,
  type GoldWeights, type Order, type OrderProduct, type OrderStoneLine, type Product, type ProductLite, type ProductVersion, type Stage, type StockGroup, type StoneLine } from '@/lib/domain';
import { Badge, Button, Chip, Drawer, ErrorNote, Field, IconButton, Input, Kbd, Menu, Segmented, Skeleton, Textarea, toast } from '@/components/kit';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StageTrack } from '@/components/order-detail/StageStepper';
import { ColourInput, ImageField, ProductSizeInput, ShapeInput, StatusBadge, StoneSizeInput, Thumb } from '@/components/domain';
import { addLine, patchLine } from '@/components/order-detail/actions';
import { CataloguePicker } from '@/components/order-detail/CataloguePicker';
import { cap, completeDetailsHref, goldColourList, isLegacyLine, isTempLine, liteFor, lineTitle } from '@/components/order-detail/lib';

type Carat = '9kt' | '14kt' | '18kt';
type Mode = 'catalogue' | 'temp' | 'vendor';
/** 'base' = the design as saved (V1) · a number = that saved version · 'new' = save a new version with this order line */
type VersionPick = 'base' | 'new' | number;
interface Row { shape: string; size: string; colour: string; pcs: string; stoneType?: string }

const GOLD_PREF = 'order.line.gold';
const CARAT_KEY: Record<Carat, keyof GoldWeights> = { '9kt': 'nineKt', '14kt': 'fourteenKt', '18kt': 'eighteenKt' };
const EMPTY_ROW: Row = { shape: '', size: '', colour: 'WHITE', pcs: '' };

const fromCatalogue = (lines: StoneLine[] = []): Row[] =>
  lines.map(l => ({ shape: (l.shape ?? '').toUpperCase(), size: l.size ? canonSize(l.shape, l.size) : '', colour: (l.colour ?? '').toUpperCase() || 'WHITE', pcs: l.count != null ? String(l.count) : '', stoneType: l.stoneType }));
const fromOrderLine = (lines: OrderStoneLine[] = []): Row[] =>
  lines.map(l => ({ shape: (l.shape ?? '').toUpperCase(), size: l.size ? canonSize(l.shape, l.size) : '', colour: (l.colour ?? '').toUpperCase() || 'WHITE', pcs: l.piecesPerUnit != null ? String(l.piecesPerUnit) : '' }));
const filled = (r: Row) => !!(r.shape.trim() || r.size.trim() || r.pcs);
const pcsOf = (r: Row) => { const n = parseInt(r.pcs, 10); return Number.isFinite(n) && n >= 0 ? n : undefined; };
/** Rows as stored on the order: canonical size, totals = pieces per unit × quantity. */
const toOrderLines = (rows: Row[], qty: number): OrderStoneLine[] => rows.filter(filled).map(r => {
  const shape = r.shape.trim().toUpperCase(), per = pcsOf(r);
  return { shape: shape || undefined, size: r.size.trim() ? canonSize(shape, r.size) : undefined, colour: r.colour.trim().toUpperCase() || 'WHITE', piecesPerUnit: per, totalPieces: per != null && qty > 0 ? per * qty : undefined };
});
const versionLabel = (v: ProductVersion) => `V${v.versionNumber}${v.name ? ` · ${v.name}` : ''}${v.size ? ` (${v.size})` : ''}`;
const hasWeights = (gw?: GoldWeights) => GOLD_CARATS.some(c => (gw?.[CARAT_KEY[c]] ?? 0) > 0);

// ── Stone lines for an order line ─────────────────────────────────────────────

function StoneRows({ rows, qty, stock, onChange }: { rows: Row[]; qty: number; stock: Map<string, StockGroup>; onChange: (rows: Row[]) => void }) {
  const patch = (i: number, p: Partial<Row>) => onChange(rows.map((r, idx) => (idx === i ? { ...r, ...p } : r)));
  const add = () => { const last = rows[rows.length - 1]; onChange([...rows, { ...EMPTY_ROW, shape: last?.shape ?? '', colour: last?.colour || 'WHITE', stoneType: last?.stoneType }]); };
  const perUnit = rows.reduce((n, r) => n + (pcsOf(r) ?? 0), 0);
  return (
    <div>
      {rows.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-line">
          <Table className="min-w-[560px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent [&>th]:h-8 [&>th]:text-xs [&>th]:font-normal [&>th]:text-ink-3">
                <TableHead>Shape</TableHead><TableHead>Size (mm)</TableHead><TableHead>Colour</TableHead><TableHead className="text-right">Per piece</TableHead><TableHead className="text-right">Needed</TableHead><TableHead className="text-right">In stock</TableHead><TableHead className="w-9" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => {
                const per = pcsOf(r), need = per != null && qty > 0 ? per * qty : null;
                const have = r.shape && r.size ? Math.max(0, stock.get(stockKey(r.shape, r.size, r.colour))?.netPcs ?? 0) : null;
                return (
                  <TableRow key={i} className="hover:bg-transparent [&>td]:p-1">
                    <TableCell><ShapeInput size="sm" className="min-w-[116px]" value={r.shape} onChange={v => patch(i, { shape: v })} /></TableCell>
                    <TableCell><StoneSizeInput size="sm" className="w-[104px]" shape={r.shape} value={r.size} onChange={v => patch(i, { size: v })} /></TableCell>
                    <TableCell><ColourInput size="sm" className="min-w-[100px]" value={r.colour} onChange={v => patch(i, { colour: v })} /></TableCell>
                    <TableCell>
                      <Input size="sm" type="number" min={0} step={1} inputMode="numeric" className="num ml-auto w-[68px] text-right" placeholder="0" aria-label="Pieces per piece" value={r.pcs} onChange={e => patch(i, { pcs: e.target.value })}
                        onKeyDown={e => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && i === rows.length - 1) { e.preventDefault(); add(); } }} />
                    </TableCell>
                    <TableCell className="num px-2! text-right font-semibold text-ink">{need ?? '—'}</TableCell>
                    <TableCell className={cn('num px-2! text-right', have != null && need != null && need > have ? 'font-medium text-danger' : 'text-ink-3')}
                      title={have != null && need != null && need > have ? `${fmtNum(need - have)} short` : undefined}>{have != null ? fmtNum(have) : '—'}</TableCell>
                    <TableCell><IconButton label="Remove stone line" variant="danger-ghost" onClick={() => onChange(rows.filter((_, idx) => idx !== i))}><Trash2 className="h-3.5 w-3.5" /></IconButton></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={add}>Add stone line</Button>
        {perUnit > 0 && <p className="num text-sm text-ink-2">{perUnit} per piece × {qty || 0} = <b className="font-semibold text-ink">{fmtNum(perUnit * (qty || 0))} pcs</b></p>}
      </div>
    </div>
  );
}

function QuantityInput({ value, onChange, invalid, autoFocus }: { value: string; onChange: (v: string) => void; invalid?: boolean; autoFocus?: boolean }) {
  const n = parseInt(value, 10) || 0;
  const ref = useRef<HTMLInputElement>(null);
  // The drawer puts focus on its first button when it opens (which pops that button's tooltip). Move it to the number
  // with a keyboard, and nowhere on a touch screen so the on-screen keyboard stays down.
  useEffect(() => {
    if (!autoFocus) return;
    const t = setTimeout(() => { if (window.matchMedia('(pointer: fine)').matches) ref.current?.focus(); else (document.activeElement as HTMLElement | null)?.blur?.(); }, 60);
    return () => clearTimeout(t);
  }, [autoFocus]);
  return (
    <div className="flex items-center gap-1">
      <IconButton label="One less" size="md" variant="secondary" disabled={n <= 1} onClick={() => onChange(String(Math.max(1, n - 1)))}><Minus className="h-4 w-4" /></IconButton>
      <Input ref={ref} type="number" min={1} step={1} inputMode="numeric" invalid={invalid} autoFocus={autoFocus} aria-label="Quantity" className="num w-16 text-center font-semibold" value={value} onChange={e => onChange(e.target.value)} onFocus={e => e.currentTarget.select()} />
      <IconButton label="One more" size="md" variant="secondary" onClick={() => onChange(String(n + 1))}><Plus className="h-4 w-4" /></IconButton>
    </div>
  );
}

/** The chosen catalogue product: big picture and what the catalogue knows about it. */
function ProductAside({ lite, full, version, carat, qty, onChange }: { lite: ProductLite; full?: Product; version?: ProductVersion; carat: Carat | ''; qty: number; onChange?: () => void }) {
  const size = version?.size || lite.size;
  const weights = hasWeights(version?.goldWeights) ? version!.goldWeights : lite.goldWeights;
  const dPcs = version ? version.totalDiamondPcs : lite.totalDiamondPcs, dCt = version ? version.totalDiamondWeight : lite.totalDiamondWeight;
  const row = 'flex items-baseline justify-between gap-3 py-1.5';
  return (
    <aside className="lg:sticky lg:top-0">
      <div className="flex gap-3 lg:block">
        <Thumb src={lite.cadImageUrl || lite.referenceImageUrl} size={640} alt={lite.designNumber} className="h-24 w-24 rounded-lg border border-line lg:aspect-square lg:h-auto lg:w-full" />
        <div className="min-w-0 flex-1 lg:mt-3">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="code text-md font-semibold text-ink">{lite.designNumber}</span>
            <StatusBadge status={lite.status} />
          </p>
          <p className="mt-0.5 text-sm text-ink-2">{[lite.category && cap(lite.category), lite.style].filter(Boolean).join(' · ') || 'No category yet'}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {onChange && <Button size="xs" variant="ghost" icon={<ArrowLeft />} onClick={onChange} className="-ml-2">Change product</Button>}
            <Link href={`/products/${lite._id}`} target="_blank" className="flex items-center gap-0.5 text-ink-3 hover:text-ink">Open in catalogue<ArrowUpRight className="h-3 w-3" /></Link>
          </p>
        </div>
      </div>
      <dl className="mt-3 divide-y divide-line border-t border-line text-sm">
        {size && <div className={row}><dt className="shrink-0 text-ink-3">Size</dt><dd className="text-right text-ink">{size}</dd></div>}
        <div className={row}>
          <dt className="shrink-0 text-ink-3">Gold weight</dt>
          <dd className="num text-right">
            {hasWeights(weights)
              ? GOLD_CARATS.filter(c => (weights?.[CARAT_KEY[c]] ?? 0) > 0).map(c => <span key={c} className={cn('ml-2.5 inline-block', c === carat ? 'font-semibold text-ink' : 'text-ink-3')}>{c} {fmtG(weights?.[CARAT_KEY[c]])}</span>)
              : <span className="text-ink-3">Not in catalogue</span>}
          </dd>
        </div>
        <div className={row}>
          <dt className="shrink-0 text-ink-3">Diamonds</dt>
          <dd className="num text-right text-ink">{dPcs ? <>{fmtNum(dPcs)} pcs · {fmtCt(dCt, 2)}{qty > 1 && <span className="text-ink-3"> each</span>}</> : <span className="text-ink-3">{full && !full.stoneLines.length ? 'No stone lines saved' : '—'}</span>}</dd>
        </div>
        {full?.rhodiumInstruction && <div className={row}><dt className="shrink-0 text-ink-3">Rhodium</dt><dd className="text-right text-ink">{full.rhodiumInstruction}</dd></div>}
        {(version?.remarks || full?.remarks) && <div className="py-1.5"><dt className="text-ink-3">Catalogue remarks</dt><dd className="mt-0.5 line-clamp-4 text-xs text-ink-2" title={version?.remarks || full?.remarks}>{version?.remarks || full?.remarks}</dd></div>}
      </dl>
    </aside>
  );
}

// ── Drawer ────────────────────────────────────────────────────────────────────

interface Props {
  open: boolean;
  order: Order;
  /** Index of the line to edit; leave out to add a new one. */
  editIndex?: number | null;
  onClose: () => void;
}

export default function AddProductDrawer({ open, order, editIndex = null, onClose }: Props) {
  if (!open) return null;
  return <LineDrawer key={editIndex ?? 'add'} order={order} editIndex={editIndex} onClose={onClose} />;
}

function LineDrawer({ order, editIndex, onClose }: { order: Order; editIndex: number | null; onClose: () => void }) {
  const line: OrderProduct | null = editIndex != null ? order.products[editIndex] ?? null : null;
  const isEdit = !!line;
  const catalogue = useProducts();
  const { data: gauge } = useGauge();
  const { stock } = useLedger();

  const [mode, setMode] = useState<Mode>(line?.isVendorProduct ? 'vendor' : line && isTempLine(line) ? 'temp' : 'catalogue');
  // Preview only: the server allots the real number when the piece is saved.
  const { data: nextTemp } = useSWR<{ code: string }>(!isEdit && mode === 'temp' ? '/api/orders/next-temp-number' : null, { revalidateOnFocus: true, dedupingInterval: 0 });
  const [picked, setPicked] = useState<ProductLite | null>(null);
  const [version, setVersion] = useState<VersionPick>('base');
  const [newVersion, setNewVersion] = useState({ name: '', size: '' });
  const [edited, setEdited] = useState<Row[] | null>(null); // null = follow the chosen product / version
  const [added, setAdded] = useState<string[]>([]);         // lines added while this drawer has been open
  const [saving, setSaving] = useState<null | 'close' | 'another'>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  const [f, setF] = useState(() => {
    const pref = getPref<{ carat: Carat | ''; colours: string[] }>(GOLD_PREF, { carat: '', colours: [] });
    return {
      productCode: line?.productCode ?? '',
      quantity: String(line?.quantity ?? 1),
      goldCarat: (line ? line.goldCarat ?? '' : pref.carat) as Carat | '',
      goldColours: line ? goldColourList(line) : pref.colours,
      findings: line?.findings ?? '',
      stage: (line?.stage ?? 'cad') as Stage,
      remarks: line?.remarks ?? '',
      description: line?.newProductDescription ?? '',
      vendorDescription: line?.vendorDescription ?? '',
      vendorDesignCode: line?.vendorDesignCode ?? '',
      vendorImage: line?.vendorReferenceImageUrl ?? '',
    };
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(prev => ({ ...prev, [k]: v }));

  // The catalogue product behind this line: the one just picked, or the one an existing line is linked to.
  const lite = isEdit ? (line ? liteFor(line, catalogue) : undefined) : picked ?? undefined;
  const { data: full } = useProduct(mode === 'catalogue' ? lite?._id : null);
  const versions = useMemo(() => [...(full?.versions ?? [])].sort((a, b) => a.versionNumber - b.versionNumber), [full]);
  const chosen = typeof version === 'number' ? versions.find(v => v.versionNumber === version) : undefined;
  const onOrder = useMemo(() => new Set(order.products.filter(p => p.productRef && !p.isCancelled).map(p => String(p.productRef))), [order.products]);

  const waitingForProduct = !isEdit && mode === 'catalogue' && !!picked && !full;
  const sourceRows = useMemo(() => (isEdit ? fromOrderLine(line?.stoneLines) : mode !== 'catalogue' ? [] : fromCatalogue(chosen ? chosen.stoneLines : full?.stoneLines)), [isEdit, line, mode, chosen, full]);
  const rows = edited ?? sourceRows;
  const qty = parseInt(f.quantity, 10) || 0;

  const errors = {
    productCode: isEdit && mode === 'catalogue' && !f.productCode.trim() ? 'Enter the product code' : '',
    quantity: qty < 1 ? 'Quantity must be at least 1' : '',
    goldColours: f.goldColours.length === 0 ? 'Choose at least one gold colour' : '',
    goldCarat: !f.goldCarat ? 'Choose the gold carat' : '',
    vendorDescription: mode === 'vendor' && !f.vendorDescription.trim() ? 'Describe the vendor piece' : '',
    description: mode === 'temp' && !f.description.trim() ? 'Describe the piece' : '',
  };
  const invalid = Object.values(errors).some(Boolean);
  const err = (k: keyof typeof errors) => (showErrors ? errors[k] || undefined : undefined);

  const pick = (p: ProductLite) => { setPicked(p); setVersion('base'); setEdited(null); setNewVersion({ name: '', size: p.size ?? '' }); setFailed(null); setShowErrors(false); };
  const chooseVersion = (v: VersionPick) => { setVersion(v); setEdited(null); };
  const startAnother = () => {
    setPicked(null); setVersion('base'); setEdited(null); setShowErrors(false); setFailed(null);
    setF(prev => ({ ...prev, productCode: '', quantity: '1', findings: '', stage: 'cad', remarks: '', description: '', vendorDescription: '', vendorDesignCode: '', vendorImage: '' }));
  };

  const showForm = isEdit || mode !== 'catalogue' || !!picked;
  const weightsFor = hasWeights(chosen?.goldWeights) ? chosen!.goldWeights : lite?.goldWeights;
  const weightEach = f.goldCarat && mode === 'catalogue' ? weightsFor?.[CARAT_KEY[f.goldCarat]] : undefined;

  async function submit(then: 'close' | 'another' = 'close') {
    if (saving || !showForm || waitingForProduct) return;
    setShowErrors(true); setFailed(null);
    if (invalid) return;
    setSaving(then);
    try {
      let lines = toOrderLines(rows, qty);
      const common: Partial<OrderProduct> = {
        quantity: qty, goldColours: f.goldColours, goldCarat: f.goldCarat as Carat, stage: f.stage,
        findings: f.findings.trim(), remarks: f.remarks.trim(), stoneLines: lines,
      };
      const vendor: Partial<OrderProduct> = {
        vendorDescription: f.vendorDescription.trim(), vendorDesignCode: f.vendorDesignCode.trim() || null, vendorReferenceImageUrl: f.vendorImage.trim() || null,
      };

      if (isEdit && editIndex != null) {
        // A temporary number is never editable; only old unlinked lines still carry a typed code.
        const body = mode === 'vendor' ? { ...common, ...vendor } : mode === 'temp' ? { ...common, newProductDescription: f.description.trim() } : line?.productRef ? common : { ...common, productCode: f.productCode.trim() };
        const fresh = await patchLine(order, editIndex, body);
        if (!fresh) return;
        setPref(GOLD_PREF, { carat: f.goldCarat, colours: f.goldColours });
        toast.success('Product updated');
        onClose();
        return;
      }

      let body: Partial<OrderProduct>, title: string;
      if (mode === 'vendor') {
        body = { ...common, ...vendor, productCode: `VENDOR-${Date.now()}`, isVendorProduct: true };
        title = lineTitle(body as OrderProduct);
      } else if (mode === 'temp') {
        // No design yet: the server ignores the code sent here and allots the next T-number.
        body = { ...common, productCode: 'T', isNewProduct: true, newProductDescription: f.description.trim() };
        title = '';
      } else {
        if (!picked) return;
        if (version === 'new') {
          // Save the new version to the catalogue first; the order line then carries exactly its stone lines.
          const stoneLines = rows.filter(filled).map(r => {
            const shape = r.shape.trim().toUpperCase(), size = r.size.trim() ? canonSize(shape, r.size) : undefined, count = pcsOf(r);
            const hit = lookupGaugeBySize(gauge, shape, size);
            return { stoneType: r.stoneType || 'Diamond', shape: shape || undefined, size, colour: r.colour.trim().toUpperCase() || 'WHITE', count, totalWeight: hit && count != null ? +(count * hit.caratPerStone).toFixed(3) : undefined };
          });
          const product = await api<Product>(`/api/products/${picked._id}/versions`, { method: 'POST', body: { name: newVersion.name.trim() || undefined, size: newVersion.size.trim() || undefined, stoneLines } });
          setProduct(product);
          const saved = product.versions.reduce((a, b) => (a.versionNumber > b.versionNumber ? a : b));
          lines = toOrderLines(fromCatalogue(saved.stoneLines), qty);
          setVersion(saved.versionNumber); setEdited(null);
        }
        body = { ...common, stoneLines: lines, productRef: picked._id, productCode: picked.designNumber, isNewProduct: false };
        title = picked.designNumber;
      }
      const fresh = await addLine(order, body);
      if (!fresh) return;
      if (mode === 'temp') title = fresh.products[fresh.products.length - 1]?.productCode ?? 'New piece';
      setPref(GOLD_PREF, { carat: f.goldCarat, colours: f.goldColours });
      toast.success(`${title}${qty > 1 ? ` × ${qty}` : ''} added to ${order.orderId}`);
      if (then === 'another') { setAdded(a => [...a, `${title}${qty > 1 ? ` × ${qty}` : ''}`]); startAnother(); }
      else onClose();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Could not save, please try again');
    } finally {
      setSaving(null);
    }
  }

  const title = isEdit ? <>Edit <span className={cn(!line?.isVendorProduct && 'code')}>{line ? lineTitle(line, lite) : 'product'}</span></> : 'Add product';
  const subtitle = <><span className="code">{order.orderId}</span> · {order.customerName}</>;
  const picking = mode === 'catalogue' && !isEdit && !picked;
  const hasAside = mode !== 'catalogue' || !!lite;

  return (
    <Drawer open onClose={onClose} title={title} subtitle={subtitle} width="xl" onSubmit={showForm ? () => { void submit('close'); } : undefined}
      footer={showForm ? <>
        <span className="mr-auto hidden items-center gap-1 text-xs text-ink-3 sm:flex"><Kbd>⌘</Kbd><Kbd>↵</Kbd> {isEdit ? 'to save' : 'to add'}</span>
        <Button onClick={onClose} className={cn(!isEdit && 'max-sm:hidden')}>Cancel</Button>
        {!isEdit && <Button loading={saving === 'another'} disabled={waitingForProduct || saving === 'close'} onClick={() => { void submit('another'); }}>Add and pick another</Button>}
        <Button type="submit" variant="primary" loading={saving === 'close'} disabled={waitingForProduct || saving === 'another'}>{isEdit ? 'Save changes' : mode === 'vendor' ? 'Add vendor piece' : mode === 'temp' ? 'Add new piece' : version === 'new' ? 'Save version and add' : 'Add to order'}</Button>
      </> : <Button variant={added.length ? 'primary' : 'secondary'} onClick={onClose}>{added.length ? 'Done' : 'Cancel'}</Button>}>
      <div className={cn('flex flex-col gap-4', picking && 'h-full')}>
        {!isEdit && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Segmented<Mode> value={mode} onChange={m => { setMode(m); setShowErrors(false); setFailed(null); setEdited(null); }}
              options={[{ value: 'catalogue', label: 'Catalogue product' }, { value: 'temp', label: <><span className="sm:hidden">New piece</span><span className="max-sm:hidden">New piece (temporary number)</span></> }, { value: 'vendor', label: 'Vendor piece' }]} />
            {added.length > 0 && <p className="flex min-w-0 items-center gap-1.5 text-sm text-ink-2"><Check className="h-3.5 w-3.5 shrink-0 text-ok" /><span className="truncate">Added {added.map((a, i) => <span key={i}>{i > 0 && ', '}<span className="code font-medium text-ink">{a}</span></span>)}</span></p>}
          </div>
        )}

        {/* ── Step 1: what is being ordered ───────────────────────────────── */}
        {picking && <CataloguePicker onPick={pick} onOrder={onOrder} className="flex-1" />}

        {/* ── Step 2: the order line, on one screen ───────────────────────── */}
        {showForm && (
          <div className={cn('grid items-start gap-x-6 gap-y-5', hasAside && 'lg:grid-cols-[280px_minmax(0,1fr)]')}>
            {mode === 'catalogue' && lite && <ProductAside lite={lite} full={full} version={chosen} carat={f.goldCarat} qty={qty} onChange={isEdit ? undefined : () => { setPicked(null); setEdited(null); }} />}
            {mode === 'temp' && (
              <aside className="lg:sticky lg:top-0">
                <div className="flex gap-3 lg:block">
                  <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg border border-dashed border-line-strong bg-sunken/50 text-ink-3 lg:aspect-square lg:h-auto lg:w-full"><PencilRuler className="h-7 w-7" strokeWidth={1.25} /></div>
                  <div className="min-w-0 lg:mt-3">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="code text-md font-semibold text-ink">{isEdit ? line?.productCode : nextTemp?.code ? `Will be ${nextTemp.code}` : 'Temporary number'}</span>
                      <Badge tone="warn">Temporary</Badge>
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-ink-3">For a piece that has no design in the catalogue yet. It gets a temporary T-number on this order. A design number is given only when the design is created in the catalogue; this can be done from the order later.</p>
                  </div>
                </div>
              </aside>
            )}
            {mode === 'vendor' && (
              <Field group label="Reference image" className="lg:sticky lg:top-0"><ImageField value={f.vendorImage} onChange={v => set('vendorImage', v)} aspect="aspect-square" /></Field>
            )}

            <div className="min-w-0 space-y-5">
              {mode === 'catalogue' && isEdit && line && !lite && (
                <Field label="Product code" required error={err('productCode')}
                  hint={isLegacyLine(line) ? <>This line is not linked to a catalogue product yet. <Link href={completeDetailsHref(order._id, line.productCode)} className="font-medium text-ink-2 underline-offset-2 hover:text-ink hover:underline">Complete product details</Link></> : undefined}>
                  <Input className="code" autoFocus value={f.productCode} invalid={!!err('productCode')} onChange={e => set('productCode', e.target.value)} />
                </Field>
              )}

              {mode === 'temp' && (
                <Field label="Description" required error={err('description')}>
                  <Textarea autoFocus={!isEdit} rows={2} placeholder="What is being made, e.g. oval solitaire ring with a halo, customer's own sketch" value={f.description} invalid={!!err('description')} onChange={e => set('description', e.target.value)} />
                </Field>
              )}

              {mode === 'vendor' && (
                <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
                  <Field label="Description" required error={err('vendorDescription')}>
                    <Textarea autoFocus={!isEdit} rows={2} placeholder="What the vendor is making, e.g. polki choker with emerald drops" value={f.vendorDescription} invalid={!!err('vendorDescription')} onChange={e => set('vendorDescription', e.target.value)} />
                  </Field>
                  <Field label="Vendor design code"><Input className="code" placeholder="e.g. VD001" value={f.vendorDesignCode} onChange={e => set('vendorDesignCode', e.target.value)} /></Field>
                </div>
              )}

              {mode === 'catalogue' && !isEdit && picked && (
                <>
                  <Field group label="Version" hint={version === 'new' ? 'The new version is saved to the catalogue when you add this line.' : versions.length ? 'Stone lines below are filled in from the version you choose.' : undefined}>
                    <div className="flex flex-wrap gap-1.5">
                      <Chip active={version === 'base'} onClick={() => chooseVersion('base')} className="h-8">V1 · Base design</Chip>
                      {versions.map(v => <Chip key={v.versionNumber} active={version === v.versionNumber} onClick={() => chooseVersion(v.versionNumber)} className="h-8">{versionLabel(v)}</Chip>)}
                      <Chip active={version === 'new'} onClick={() => chooseVersion('new')} className="h-8"><Plus className="h-3.5 w-3.5" />New version</Chip>
                    </div>
                  </Field>
                  {version === 'new' && (
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Version name"><Input placeholder="e.g. Rose gold, larger centre" value={newVersion.name} onChange={e => setNewVersion(v => ({ ...v, name: e.target.value }))} /></Field>
                      <Field label="Size"><ProductSizeInput category={picked.category} style={picked.style} value={newVersion.size} onChange={v => setNewVersion(s => ({ ...s, size: v }))} /></Field>
                    </div>
                  )}
                </>
              )}

              <div className="grid gap-x-6 gap-y-4 sm:grid-cols-[auto_minmax(0,1fr)]">
                <Field group label="Quantity" required error={err('quantity')}><QuantityInput key={picked?._id ?? 'q'} autoFocus={isEdit || mode === 'catalogue'} value={f.quantity} invalid={!!err('quantity')} onChange={v => set('quantity', v)} /></Field>
                <Field group label="Stage">
                  <StageTrack stage={f.stage} onChange={v => set('stage', v)} className="h-8" />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field group label="Gold carat" required error={err('goldCarat')}
                  hint={weightEach ? `About ${fmtG(weightEach)} each${qty > 1 ? ` · ${fmtG(weightEach * qty)} for ${qty}` : ''}` : f.goldCarat && mode === 'catalogue' && lite ? `The catalogue has no ${f.goldCarat} weight for this design.` : undefined}>
                  <div className="flex gap-1.5">
                    {GOLD_CARATS.map(c => <Chip key={c} active={f.goldCarat === c} onClick={() => set('goldCarat', c)} className="h-8 flex-1 justify-center">{c}</Chip>)}
                  </div>
                </Field>
                <Field group label="Gold colour" required error={err('goldColours')} hint="Pick more than one for two-tone pieces.">
                  <div className="flex gap-1.5">
                    {GOLD_COLOURS.map(c => {
                      const v = c.toLowerCase(), on = f.goldColours.includes(v);
                      return (
                        <Chip key={c} active={on} onClick={() => set('goldColours', on ? f.goldColours.filter(g => g !== v) : [...f.goldColours, v])} className="h-8 flex-1 justify-center">
                          {on && <Check className="h-3.5 w-3.5" />}{cap(v)}
                        </Chip>
                      );
                    })}
                  </div>
                </Field>
              </div>

              <Field label="Findings"><Input placeholder="e.g. peg head, push back" value={f.findings} onChange={e => set('findings', e.target.value)} /></Field>

              <div>
                <div className="mb-1 flex min-h-6 items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink-2">Stone lines{rows.filter(filled).length ? <span className="num ml-1.5 font-normal text-ink-3">{plural(rows.filter(filled).length, 'line')}</span> : null}</span>
                  {mode === 'catalogue' && full && (isEdit || edited) && (
                    isEdit
                      ? <Menu align="end" trigger={toggle => <Button size="xs" variant="ghost" icon={<RotateCcw className="h-3 w-3" />} onClick={toggle}>Refill from catalogue</Button>}
                          items={[{ label: 'V1 · Base design', onSelect: () => setEdited(fromCatalogue(full.stoneLines)) }, ...versions.map(v => ({ label: versionLabel(v), onSelect: () => setEdited(fromCatalogue(v.stoneLines)) }))]} />
                      : <Button size="xs" variant="ghost" icon={<RotateCcw className="h-3 w-3" />} onClick={() => setEdited(null)}>Reset to {chosen ? `V${chosen.versionNumber}` : 'base design'}</Button>
                  )}
                </div>
                {waitingForProduct ? <div className="space-y-1.5"><Skeleton className="h-8" /><Skeleton className="h-8" /></div>
                  : <StoneRows rows={rows} qty={qty} stock={stock} onChange={setEdited} />}
                {!waitingForProduct && rows.length === 0 && mode === 'catalogue' && !isEdit && <p className="mt-1.5 text-xs text-ink-3">This {chosen ? 'version' : 'product'} has no stone lines in the catalogue.</p>}
              </div>

              <Field label="Remarks"><Textarea rows={2} placeholder="Notes for this product only" value={f.remarks} onChange={e => set('remarks', e.target.value)} /></Field>

              {failed && <ErrorNote>{failed}</ErrorNote>}
            </div>
          </div>
        )}
      </div>
      <span className="sr-only" aria-live="polite">{saving ? 'Saving' : ''}</span>
    </Drawer>
  );
}
