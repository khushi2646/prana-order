'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Ban, ExternalLink, MessageSquarePlus, Minus, MoreHorizontal, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchProduct } from '@/lib/client';
import { MAX_VENDOR_FOLLOWUPS, canonSize, fmtDateShort, type Order, type OrderProduct, type Product, type ProductLite } from '@/lib/domain';
import { Badge, Button, IconButton, Input, Menu, confirm, toast } from '@/components/ui';
import { Thumb } from '@/components/domain';
import { addVendorFollowUp, patchLine, removeLine } from './actions';
import { cap, completeDetailsHref, goldColourList, isLegacyLine, lineImage, lineTitle } from './lib';
import { StageStepper } from './StageStepper';

/** − 2 + : quantity that saves as you click (typed values save on Enter or when you leave the box). */
function Quantity({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => { if (draft == null) return; const n = parseInt(draft, 10); setDraft(null); if (Number.isFinite(n) && n >= 1 && n !== value) onChange(n); };
  const btn = 'flex h-full w-7 items-center justify-center text-ink-3 transition-colors hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-40';
  return (
    <span className="inline-flex h-7 items-stretch overflow-hidden rounded-md border border-line-strong bg-surface">
      <button type="button" aria-label="One less" title="One less" className={btn} disabled={value <= 1} onClick={() => onChange(value - 1)}><Minus className="h-3.5 w-3.5" /></button>
      <input aria-label="Quantity" inputMode="numeric" className="num w-9 border-x border-line bg-transparent text-center text-sm font-semibold text-ink outline-none focus:bg-brand-soft"
        value={draft ?? value} onFocus={e => e.currentTarget.select()} onChange={e => setDraft(e.target.value.replace(/\D/g, ''))} onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }} />
      <button type="button" aria-label="One more" title="One more" className={btn} onClick={() => onChange(value + 1)}><Plus className="h-3.5 w-3.5" /></button>
    </span>
  );
}

const GOLD_DOT: Record<string, string> = { yellow: 'bg-gold', white: 'bg-line-strong', rose: 'bg-danger/40' };

function VendorFollowUps({ order, index, product }: { order: Order; index: number; product: OrderProduct }) {
  const list = product.vendorFollowUps ?? [];
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const full = list.length >= MAX_VENDOR_FOLLOWUPS;
  const add = async () => {
    const notes = text.trim(); if (!notes || busy) return;
    setBusy(true);
    const ok = await addVendorFollowUp(order, index, notes);
    setBusy(false);
    if (ok) { setText(''); toast.success('Follow-up added'); }
  };
  return (
    <div className="border-t border-line px-4 py-3">
      <p className="eyebrow mb-1.5">Vendor follow-ups <span className="num font-normal normal-case tracking-normal">{list.length}/{MAX_VENDOR_FOLLOWUPS}</span></p>
      {list.length > 0 && (
        <ul className="mb-2 space-y-1">
          {list.map((fu, i) => <li key={i} className="flex gap-3 text-sm"><span className="num w-16 shrink-0 text-ink-3">{fmtDateShort(fu.date)}</span><span className="min-w-0 text-ink">{fu.notes}</span></li>)}
        </ul>
      )}
      {full ? <p className="text-xs text-ink-3">The maximum of {MAX_VENDOR_FOLLOWUPS} follow-ups has been reached.</p> : (
        <div className="flex gap-2">
          <Input size="sm" prefix={<MessageSquarePlus />} placeholder="What did the vendor say?" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }} />
          <Button size="sm" loading={busy} disabled={!text.trim()} onClick={add}>Add</Button>
        </div>
      )}
    </div>
  );
}

export function ProductLineCard({ order, index, product, lite, full, onEdit }:
  { order: Order; index: number; product: OrderProduct; lite?: ProductLite; full?: Product; onEdit: () => void }) {
  const cancelled = !!product.isCancelled;
  const vendor = !!product.isVendorProduct;
  const title = lineTitle(product, lite);
  const colours = goldColourList(product);
  const lines = product.stoneLines ?? [];
  const totalPcs = lines.reduce((n, l) => n + (l.totalPieces ?? 0), 0);
  // The manufacturing run logged for this order, when there is one.
  const run = full?.manufacturingRuns?.find(r => String(r.orderMongoId) === order._id) ?? null;

  const setCancelled = async (value: boolean) => {
    const fresh = await patchLine(order, index, { isCancelled: value });
    if (fresh) toast.success(value ? `${title} cancelled` : `${title} restored`, { label: 'Undo', onClick: () => { void patchLine(fresh, index, { isCancelled: !value }); } });
  };
  const remove = async () => {
    if (!(await confirm({ title: `Remove ${title} from this order?`, message: 'The line is deleted from the order. To keep it on record without counting it, cancel it instead.', danger: true, confirmLabel: 'Remove' }))) return;
    if (await removeLine(order, index)) toast.success(`${title} removed`);
  };

  const href = lite ? `/products/${lite._id}` : null;
  const thumb = <Thumb src={lineImage(product, lite)} size={240} className="h-[72px] w-[72px] rounded-md border border-line" />;

  return (
    <article className={cn('card', cancelled && 'bg-sunken/50')}>
      <div className="flex gap-3 p-4">
        <div className={cn(cancelled && 'opacity-50 grayscale')}>
          {href ? <Link href={href} onMouseEnter={() => prefetchProduct(lite!._id)} title="Open in the catalogue">{thumb}</Link> : thumb}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <div className={cn('min-w-0 flex-1', cancelled && 'opacity-60')}>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {vendor
                  ? <span className={cn('text-md font-semibold text-ink', cancelled && 'line-through')}>{product.vendorDescription || product.productCode}</span>
                  : href
                    ? <Link href={href} onMouseEnter={() => prefetchProduct(lite!._id)} className={cn('code text-md font-semibold text-ink hover:text-brand', cancelled && 'line-through')}>{title}</Link>
                    : <span className={cn('code text-md font-semibold text-ink', cancelled && 'line-through')}>{title}</span>}
                {vendor && <Badge tone="violet">Vendor</Badge>}
                {vendor && product.vendorDesignCode && <span className="code text-sm text-ink-2">{product.vendorDesignCode}</span>}
                {cancelled && <Badge tone="neutral"><Ban className="h-3 w-3" />Cancelled</Badge>}
              </p>
              {!vendor && (
                <p className="mt-0.5 truncate text-sm text-ink-3">
                  {[lite?.category, lite?.style, lite?.size].filter(Boolean).join(' · ') || product.newProductDescription || (lite ? 'No category yet' : 'Not in the catalogue')}
                  {run && <span className="code ml-2 text-xs">Run {title}-{String(run.runNumber).padStart(3, '0')}</span>}
                </p>
              )}
            </div>
            <Menu trigger={toggle => <IconButton label="More actions" onClick={toggle}><MoreHorizontal className="h-4 w-4" /></IconButton>}
              items={[
                { label: 'Edit', icon: <Pencil />, onSelect: onEdit },
                ...(href ? [{ label: 'Open in catalogue', icon: <ExternalLink />, onSelect: () => window.open(href, '_blank') }] : []),
                cancelled
                  ? { label: 'Restore', icon: <RotateCcw />, onSelect: () => { void setCancelled(false); }, separatorBefore: true }
                  : { label: 'Cancel this product', icon: <Ban />, onSelect: () => { void setCancelled(true); }, separatorBefore: true },
                { label: 'Remove from order', icon: <Trash2 />, danger: true, onSelect: () => { void remove(); } },
              ]} />
          </div>

          <div className={cn('mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm', cancelled && 'opacity-60')}>
            <span className="inline-flex items-center gap-2"><span className="text-xs text-ink-3">Qty</span>
              {cancelled ? <span className="num font-semibold text-ink">{product.quantity}</span> : <Quantity value={product.quantity} onChange={n => { void patchLine(order, index, { quantity: n }); }} />}
            </span>
            {(product.goldCarat || colours.length > 0) && (
              <span className="inline-flex items-center gap-1.5">
                {product.goldCarat && <Badge tone="gold">{product.goldCarat}</Badge>}
                {colours.map(c => <Badge key={c} tone="neutral"><span className={cn('h-2 w-2 rounded-full', GOLD_DOT[c] ?? 'bg-ink-3')} />{cap(c)}</Badge>)}
              </span>
            )}
            {product.findings && <span className="min-w-0"><span className="mr-1.5 text-xs text-ink-3">Findings</span><span className="text-ink">{product.findings}</span></span>}
            {full?.rhodiumInstruction && <span className="min-w-0"><span className="mr-1.5 text-xs text-ink-3">Rhodium</span><span className="text-ink">{full.rhodiumInstruction}</span></span>}
          </div>
        </div>
      </div>

      {isLegacyLine(product) && (
        <p className="border-t border-line px-4 py-2 text-xs text-ink-3">
          Added before products had to be in the catalogue.{' '}
          <Link href={completeDetailsHref(order._id, product.productCode)} className="font-medium text-brand hover:underline">Complete product details</Link>
        </p>
      )}

      {cancelled ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-sm text-ink-3">
          <span>Cancelled: not counted in progress, the diamond summary or closing the order.</span>
          <Button size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => { void setCancelled(false); }}>Restore</Button>
        </div>
      ) : (
        <div className="border-t border-line px-2 py-1.5 sm:px-4">
          <StageStepper stage={product.stage ?? 'cad'} onChange={stage => { void patchLine(order, index, { stage }); }} />
        </div>
      )}

      {lines.length > 0 && (
        <div className={cn('overflow-x-auto border-t border-line', cancelled && 'opacity-60')}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-2xs font-semibold uppercase tracking-[0.06em] text-ink-3">
                <th className="py-1.5 pl-4 pr-2 sm:pr-3 font-semibold">Shape</th><th className="px-2 sm:px-3 py-1.5 font-semibold">Size</th><th className="px-2 sm:px-3 py-1.5 font-semibold">Colour</th>
                <th className="px-2 sm:px-3 py-1.5 text-right font-semibold">Per piece</th><th className="py-1.5 pl-2 pr-4 sm:pl-3 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i} className="border-t border-line/70">
                  <td className="py-1.5 pl-4 pr-2 sm:pr-3 text-ink">{(l.shape ?? '').toUpperCase() || '—'}</td>
                  <td className="num px-2 sm:px-3 py-1.5 text-ink">{l.size ? canonSize(l.shape, l.size) : '—'}</td>
                  <td className="px-2 sm:px-3 py-1.5 text-ink-2">{(l.colour ?? '').toUpperCase() || 'WHITE'}</td>
                  <td className="num px-2 sm:px-3 py-1.5 text-right text-ink-2">{l.piecesPerUnit ?? '—'}</td>
                  <td className="num py-1.5 pl-2 pr-4 sm:pl-3 text-right font-semibold text-ink">{l.totalPieces ?? '—'}</td>
                </tr>
              ))}
            </tbody>
            {lines.length > 1 && (
              <tfoot><tr className="border-t border-line"><td colSpan={4} className="py-1.5 pl-4 pr-2 sm:pr-3 text-xs text-ink-3">{lines.length} stone lines</td><td className="num py-1.5 pl-2 pr-4 sm:pl-3 text-right font-semibold text-ink">{totalPcs}</td></tr></tfoot>
            )}
          </table>
        </div>
      )}

      {product.remarks && <p className={cn('border-t border-line px-4 py-2.5 text-sm text-ink-2', cancelled && 'opacity-60')}><span className="mr-1.5 text-xs text-ink-3">Remarks</span>{product.remarks}</p>}

      {vendor && !cancelled && <VendorFollowUps order={order} index={index} product={product} />}
      {vendor && cancelled && (product.vendorFollowUps?.length ?? 0) > 0 && (
        <ul className="space-y-1 border-t border-line px-4 py-2.5 opacity-60">
          {product.vendorFollowUps!.map((fu, i) => <li key={i} className="flex gap-3 text-sm"><span className="num w-16 shrink-0 text-ink-3">{fmtDateShort(fu.date)}</span><span className="text-ink">{fu.notes}</span></li>)}
        </ul>
      )}
    </article>
  );
}
