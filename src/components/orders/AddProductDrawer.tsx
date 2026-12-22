'use client';
// Add a product to an order, or edit a line that is already on it.
// Products exist in the catalogue before they are ordered: this drawer only picks an existing catalogue product
// (then one of its versions) or records a vendor piece. It never creates a catalogue product or allots a design number.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, CheckCircle2, ExternalLink, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, getPref, setPref, setProduct, useGauge, useProduct, useProducts } from '@/lib/client';
import { GOLD_CARATS, GOLD_COLOURS } from '@/lib/catalog';
import { STAGES, canonSize, fmtCt, fmtG, lookupGaugeBySize, plural,
  type GoldWeights, type Order, type OrderProduct, type OrderStoneLine, type Product, type ProductLite, type ProductVersion, type Stage, type StoneLine } from '@/lib/domain';
import { Button, Chip, Drawer, ErrorNote, Field, IconButton, Input, Menu, Segmented, Select, Skeleton, Textarea, toast } from '@/components/ui';
import { ColourInput, ImageField, ProductPicker, ProductSizeInput, ShapeInput, StatusBadge, StoneSizeInput, Thumb } from '@/components/domain';
import { FieldGroup } from '@/components/order-detail/FieldGroup';
import { addLine, patchLine } from '@/components/order-detail/actions';
import { cap, goldColourList, isLegacyLine, liteFor, lineTitle } from '@/components/order-detail/lib';

type Carat = '9kt' | '14kt' | '18kt';
type Mode = 'catalogue' | 'vendor';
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
const weightsText = (gw?: GoldWeights) => GOLD_CARATS.map(c => [c, gw?.[CARAT_KEY[c]]] as const).filter(([, w]) => w != null && w > 0).map(([c, w]) => `${c} ${fmtG(w)}`).join(' · ');

// ── Stone lines for an order line ─────────────────────────────────────────────

function StoneRows({ rows, qty, onChange }: { rows: Row[]; qty: number; onChange: (rows: Row[]) => void }) {
  const patch = (i: number, p: Partial<Row>) => onChange(rows.map((r, idx) => (idx === i ? { ...r, ...p } : r)));
  const add = () => { const last = rows[rows.length - 1]; onChange([...rows, { ...EMPTY_ROW, shape: last?.shape ?? '', colour: last?.colour || 'WHITE', stoneType: last?.stoneType }]); };
  const perUnit = rows.reduce((n, r) => n + (pcsOf(r) ?? 0), 0);
  return (
    <div>
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[520px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="bg-sunken text-left text-2xs font-semibold uppercase tracking-[0.06em] text-ink-3">
                <th className="px-2 py-1.5">Shape</th><th className="px-2 py-1.5">Size (mm)</th><th className="px-2 py-1.5">Colour</th>
                <th className="px-2 py-1.5 text-right">Per piece</th><th className="px-2 py-1.5 text-right">Total</th><th className="w-9" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const per = pcsOf(r);
                return (
                  <tr key={i}>
                    <td className="border-t border-line p-1"><ShapeInput size="sm" className="min-w-[116px]" value={r.shape} onChange={v => patch(i, { shape: v })} /></td>
                    <td className="border-t border-line p-1"><StoneSizeInput size="sm" className="w-[104px]" shape={r.shape} value={r.size} onChange={v => patch(i, { size: v })} /></td>
                    <td className="border-t border-line p-1"><ColourInput size="sm" className="min-w-[100px]" value={r.colour} onChange={v => patch(i, { colour: v })} /></td>
                    <td className="border-t border-line p-1">
                      <Input size="sm" type="number" min={0} step={1} inputMode="numeric" className="num ml-auto w-[68px] text-right" placeholder="0" value={r.pcs} onChange={e => patch(i, { pcs: e.target.value })}
                        onKeyDown={e => { if (e.key === 'Enter' && i === rows.length - 1) { e.preventDefault(); add(); } }} />
                    </td>
                    <td className="num border-t border-line px-2 py-1 text-right font-semibold text-ink">{per != null && qty > 0 ? per * qty : '—'}</td>
                    <td className="border-t border-line p-1"><IconButton label="Remove stone line" variant="danger-ghost" onClick={() => onChange(rows.filter((_, idx) => idx !== i))}><Trash2 className="h-3.5 w-3.5" /></IconButton></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={add}>Add stone line</Button>
        {perUnit > 0 && <p className="num text-sm text-ink-2">{perUnit} pcs per piece × {qty || 0} = <b className="font-semibold text-ink">{perUnit * (qty || 0)} pcs</b></p>}
      </div>
    </div>
  );
}

function QuantityInput({ value, onChange, invalid, autoFocus }: { value: string; onChange: (v: string) => void; invalid?: boolean; autoFocus?: boolean }) {
  const n = parseInt(value, 10) || 0;
  return (
    <div className="flex items-center gap-1">
      <IconButton label="One less" size="md" variant="secondary" disabled={n <= 1} onClick={() => onChange(String(Math.max(1, n - 1)))}><Minus className="h-4 w-4" /></IconButton>
      <Input type="number" min={1} step={1} inputMode="numeric" invalid={invalid} autoFocus={autoFocus} className="num w-16 text-center" value={value} onChange={e => onChange(e.target.value)} onFocus={e => e.currentTarget.select()} />
      <IconButton label="One more" size="md" variant="secondary" onClick={() => onChange(String(n + 1))}><Plus className="h-4 w-4" /></IconButton>
    </div>
  );
}

/** The chosen catalogue product, shown back for confirmation. */
function ProductSummary({ lite, full, version, onChange }: { lite: ProductLite; full?: Product; version?: ProductVersion; onChange?: () => void }) {
  const size = version?.size || lite.size;
  const weights = weightsText(version?.goldWeights && weightsText(version.goldWeights) ? version.goldWeights : lite.goldWeights);
  const dPcs = version ? version.totalDiamondPcs : lite.totalDiamondPcs, dCt = version ? version.totalDiamondWeight : lite.totalDiamondWeight;
  return (
    <div className="flex gap-3 rounded-lg border border-line bg-sunken/40 p-3">
      <Thumb src={lite.cadImageUrl || lite.referenceImageUrl} size={240} className="h-20 w-20 rounded-md border border-line" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="code text-md font-semibold text-ink">{lite.designNumber}</span>
          <StatusBadge status={lite.status} />
          <Link href={`/products/${lite._id}`} target="_blank" className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-brand"><ExternalLink className="h-3 w-3" />Open</Link>
        </p>
        <p className="mt-0.5 truncate text-sm text-ink-2">{[lite.category, lite.style].filter(Boolean).join(' · ') || 'No category yet'}</p>
        <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          <dt className="text-ink-3">Size</dt><dd className="truncate text-ink-2">{size || '—'}</dd>
          <dt className="text-ink-3">Gold</dt><dd className="num truncate text-ink-2">{weights || '—'}</dd>
          <dt className="text-ink-3">Diamonds</dt><dd className="num truncate text-ink-2">{dPcs ? `${dPcs} pcs · ${fmtCt(dCt)}` : full && !full.stoneLines.length ? 'No stone lines saved' : '—'}</dd>
        </dl>
      </div>
      {onChange && <Button size="sm" variant="ghost" className="self-start" icon={<ArrowLeft className="h-3.5 w-3.5" />} onClick={onChange}>Change</Button>}
    </div>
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

  const [mode, setMode] = useState<Mode>(line?.isVendorProduct ? 'vendor' : 'catalogue');
  const [picked, setPicked] = useState<ProductLite | null>(null);
  const [version, setVersion] = useState<VersionPick>('base');
  const [newVersion, setNewVersion] = useState({ name: '', size: '' });
  const [edited, setEdited] = useState<Row[] | null>(null); // null = follow the chosen product / version
  const [done, setDone] = useState<string | null>(null);    // title of the line just added
  const [addedCount, setAddedCount] = useState(0);
  const [saving, setSaving] = useState(false);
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

  const waitingForProduct = !isEdit && mode === 'catalogue' && !!picked && !full;
  const sourceRows = useMemo(() => (isEdit ? fromOrderLine(line?.stoneLines) : mode === 'vendor' ? [] : fromCatalogue(chosen ? chosen.stoneLines : full?.stoneLines)), [isEdit, line, mode, chosen, full]);
  const rows = edited ?? sourceRows;
  const qty = parseInt(f.quantity, 10) || 0;

  const errors = {
    productCode: isEdit && mode === 'catalogue' && !f.productCode.trim() ? 'Enter the product code' : '',
    quantity: qty < 1 ? 'Quantity must be at least 1' : '',
    goldColours: f.goldColours.length === 0 ? 'Choose at least one gold colour' : '',
    goldCarat: !f.goldCarat ? 'Choose the gold carat' : '',
    vendorDescription: mode === 'vendor' && !f.vendorDescription.trim() ? 'Describe the vendor piece' : '',
  };
  const invalid = Object.values(errors).some(Boolean);
  const err = (k: keyof typeof errors) => (showErrors ? errors[k] || undefined : undefined);

  const pick = (p: ProductLite) => { setPicked(p); setVersion('base'); setEdited(null); setNewVersion({ name: '', size: p.size ?? '' }); setFailed(null); };
  const chooseVersion = (v: VersionPick) => { setVersion(v); setEdited(null); };
  const startAnother = () => {
    setDone(null); setPicked(null); setVersion('base'); setEdited(null); setShowErrors(false); setFailed(null);
    setF(prev => ({ ...prev, productCode: '', quantity: '1', findings: '', stage: 'cad', remarks: '', vendorDescription: '', vendorDesignCode: '', vendorImage: '' }));
  };

  const showForm = isEdit || mode === 'vendor' || !!picked;
  const weightEach = f.goldCarat && mode === 'catalogue' ? (chosen?.goldWeights?.[CARAT_KEY[f.goldCarat]] ?? lite?.goldWeights?.[CARAT_KEY[f.goldCarat]]) : undefined;

  async function submit() {
    if (done || saving || !showForm || waitingForProduct) return;
    setShowErrors(true); setFailed(null);
    if (invalid) return;
    setSaving(true);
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
        const body = mode === 'vendor' ? { ...common, ...vendor } : line?.productRef ? common : { ...common, productCode: f.productCode.trim() };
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
      setPref(GOLD_PREF, { carat: f.goldCarat, colours: f.goldColours });
      toast.success(`${title}${qty > 1 ? ` × ${qty}` : ''} added to ${order.orderId}`);
      setAddedCount(n => n + 1);
      setDone(title);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Could not save, please try again');
    } finally {
      setSaving(false);
    }
  }

  const title = isEdit ? `Edit ${line ? lineTitle(line, lite) : 'product'}` : 'Add product';
  const subtitle = `${order.orderId} · ${order.customerName}`;

  // ── After adding: offer another ─────────────────────────────────────────────
  if (done) {
    return (
      <Drawer open onClose={onClose} title="Add product" subtitle={subtitle} width="lg"
        footer={<><Button onClick={onClose}>Done</Button><Button variant="primary" autoFocus icon={<Plus className="h-4 w-4" />} onClick={startAnother}>Add another</Button></>}>
        <div className="flex flex-col items-center px-6 py-14 text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-ok-soft text-ok"><CheckCircle2 className="h-5 w-5" /></div>
          <p className="text-md font-semibold text-ink"><span className="code">{done}</span> is on the order</p>
          <p className="mt-1 max-w-sm text-sm text-ink-3">
            {addedCount > 1 ? `${plural(addedCount, 'product')} added just now. ` : ''}It starts at {STAGES.find(s => s.value === f.stage)?.label ?? 'CAD'}. Add another product, or close to go back to the order.
          </p>
        </div>
      </Drawer>
    );
  }

  return (
    <Drawer open onClose={onClose} title={title} subtitle={subtitle} width="lg" onSubmit={showForm ? submit : undefined}
      footer={showForm ? <>
        <span className="mr-auto hidden text-xs text-ink-3 sm:block">⌘↵ to save</span>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" loading={saving} disabled={waitingForProduct}>{isEdit ? 'Save changes' : mode === 'vendor' ? 'Add vendor piece' : version === 'new' ? 'Save version and add' : 'Add to order'}</Button>
      </> : <Button onClick={onClose}>{addedCount ? 'Done' : 'Cancel'}</Button>}>
      <div className="space-y-5">
        {!isEdit && (
          <Segmented<Mode> value={mode} onChange={m => { setMode(m); setShowErrors(false); setFailed(null); setEdited(null); }}
            options={[{ value: 'catalogue', label: 'Catalogue product' }, { value: 'vendor', label: 'Vendor piece' }]} />
        )}

        {/* ── What is being ordered ───────────────────────────────────────── */}
        {mode === 'catalogue' && !isEdit && !picked && (
          <div>
            <ProductPicker onPick={pick} />
            <p className="mt-2 text-xs text-ink-3">Only products that are already in the catalogue can be ordered. For a new design, add it under <Link href="/products?new=1" className="font-medium text-brand hover:underline">Products</Link> first.</p>
          </div>
        )}

        {mode === 'catalogue' && !isEdit && picked && (
          <>
            <ProductSummary lite={picked} full={full} version={chosen} onChange={() => { setPicked(null); setEdited(null); }} />
            <FieldGroup label="Version" hint={version === 'new' ? 'The new version is saved to the catalogue when you add this line.' : versions.length ? 'Stone lines below are filled in from the version you choose.' : undefined}>
              <div className="flex flex-wrap gap-1.5">
                <Chip active={version === 'base'} onClick={() => chooseVersion('base')}>V1 · Base design</Chip>
                {versions.map(v => <Chip key={v.versionNumber} active={version === v.versionNumber} onClick={() => chooseVersion(v.versionNumber)}>{versionLabel(v)}</Chip>)}
                <Chip active={version === 'new'} onClick={() => chooseVersion('new')}><Plus className="h-3.5 w-3.5" />New version</Chip>
              </div>
            </FieldGroup>
            {version === 'new' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Version name"><Input placeholder="e.g. Rose gold, larger centre" value={newVersion.name} onChange={e => setNewVersion(v => ({ ...v, name: e.target.value }))} /></Field>
                <Field label="Size"><ProductSizeInput category={picked.category} style={picked.style} value={newVersion.size} onChange={v => setNewVersion(s => ({ ...s, size: v }))} /></Field>
              </div>
            )}
          </>
        )}

        {mode === 'catalogue' && isEdit && line && (
          lite ? <ProductSummary lite={lite} full={full} />
            : (
              <Field label="Product code" required error={err('productCode')} hint={isLegacyLine(line) ? 'This line is not linked to a catalogue product yet.' : undefined}>
                <Input className="code" autoFocus value={f.productCode} invalid={!!err('productCode')} onChange={e => set('productCode', e.target.value)} />
              </Field>
            )
        )}

        {mode === 'vendor' && (
          <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
            <div className="space-y-4">
              <Field label="Description" required error={err('vendorDescription')}>
                <Textarea autoFocus={!isEdit} rows={3} placeholder="What the vendor is making, e.g. polki choker with emerald drops" value={f.vendorDescription} invalid={!!err('vendorDescription')} onChange={e => set('vendorDescription', e.target.value)} />
              </Field>
              <Field label="Vendor design code"><Input className="code" placeholder="e.g. VD001" value={f.vendorDesignCode} onChange={e => set('vendorDesignCode', e.target.value)} /></Field>
            </div>
            <FieldGroup label="Reference image"><ImageField value={f.vendorImage} onChange={v => set('vendorImage', v)} /></FieldGroup>
          </div>
        )}

        {/* ── The order line ──────────────────────────────────────────────── */}
        {showForm && (
          <>
            <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
              <FieldGroup label="Quantity" required error={err('quantity')}><QuantityInput key={picked?._id ?? 'q'} autoFocus={!isEdit && mode === 'catalogue'} value={f.quantity} invalid={!!err('quantity')} onChange={v => set('quantity', v)} /></FieldGroup>
              <Field label="Stage">
                <Select value={f.stage} onChange={e => set('stage', e.target.value as Stage)} options={STAGES.map(s => ({ value: s.value, label: s.label }))} />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FieldGroup label="Gold carat" required error={err('goldCarat')}
                hint={weightEach ? `About ${fmtG(weightEach)} each${qty > 1 ? ` · ${fmtG(weightEach * qty)} for ${qty}` : ''}` : undefined}>
                <div className="flex gap-1.5">
                  {GOLD_CARATS.map(c => <Chip key={c} active={f.goldCarat === c} onClick={() => set('goldCarat', c)} className="h-9 flex-1 justify-center">{c}</Chip>)}
                </div>
              </FieldGroup>
              <FieldGroup label="Gold colour" required error={err('goldColours')} hint="Pick more than one for two-tone pieces.">
                <div className="flex gap-1.5">
                  {GOLD_COLOURS.map(c => {
                    const v = c.toLowerCase(), on = f.goldColours.includes(v);
                    return (
                      <Chip key={c} active={on} onClick={() => set('goldColours', on ? f.goldColours.filter(g => g !== v) : [...f.goldColours, v])} className="h-9 flex-1 justify-center">
                        {on && <Check className="h-3.5 w-3.5" />}{cap(v)}
                      </Chip>
                    );
                  })}
                </div>
              </FieldGroup>
            </div>

            <Field label="Findings"><Input placeholder="e.g. peg head, push back" value={f.findings} onChange={e => set('findings', e.target.value)} /></Field>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-2">Stone lines{rows.filter(filled).length ? <span className="ml-1.5 text-ink-3">{rows.filter(filled).length}</span> : null}</span>
                {mode === 'catalogue' && full && (isEdit || edited) && (
                  isEdit
                    ? <Menu align="end" trigger={toggle => <Button size="xs" variant="ghost" icon={<RotateCcw className="h-3 w-3" />} onClick={toggle}>Refill from catalogue</Button>}
                        items={[{ label: 'V1 · Base design', onSelect: () => setEdited(fromCatalogue(full.stoneLines)) }, ...versions.map(v => ({ label: versionLabel(v), onSelect: () => setEdited(fromCatalogue(v.stoneLines)) }))]} />
                    : <Button size="xs" variant="ghost" icon={<RotateCcw className="h-3 w-3" />} onClick={() => setEdited(null)}>Reset to {chosen ? `V${chosen.versionNumber}` : 'base design'}</Button>
                )}
              </div>
              {waitingForProduct ? <div className="space-y-1.5"><Skeleton className="h-8" /><Skeleton className="h-8" /></div>
                : <StoneRows rows={rows} qty={qty} onChange={setEdited} />}
              {!waitingForProduct && rows.length === 0 && mode === 'catalogue' && !isEdit && <p className="mt-1.5 text-xs text-ink-3">This {chosen ? 'version' : 'product'} has no stone lines in the catalogue.</p>}
            </div>

            <Field label="Remarks"><Textarea rows={2} placeholder="Notes for this product only" value={f.remarks} onChange={e => set('remarks', e.target.value)} /></Field>

            {failed && <ErrorNote>{failed}</ErrorNote>}
          </>
        )}
      </div>
      <span className={cn('sr-only')} aria-live="polite">{saving ? 'Saving' : ''}</span>
    </Drawer>
  );
}
