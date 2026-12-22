'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Ban, Check, Expand, Minus, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchProduct } from '@/lib/client';
import { MAX_VENDOR_FOLLOWUPS, canonSize, fmtCt, fmtDateShort, fmtG, fmtNum, plural, relDay,
  type Order, type OrderProduct, type Product, type ProductLite, type StockGroup } from '@/lib/domain';
import { Badge, Button, Card, IconButton, Input, Menu, Tip, confirm, toast } from '@/components/kit';
import { ButtonGroup } from '@/components/ui/button-group';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

import { StageBadge, Thumb } from '@/components/domain';
import { addVendorFollowUp, patchLine, removeLine } from './actions';
import { cap, completeDetailsHref, coverOf, createDesignHref, goldColourList, isLegacyLine, isTempLine, lineImage, lineKey, lineTitle, piecesOf, type DiamondRow, type LineFacts } from './lib';
import { StageStepper } from './StageStepper';
import { ImageLightbox } from './ImageLightbox';

/** − 2 + : quantity that saves as you click (typed values save on Enter or when you leave the box). */
function Quantity({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => { if (draft == null) return; const n = parseInt(draft, 10); setDraft(null); if (Number.isFinite(n) && n >= 1 && n !== value) onChange(n); };
  return (
    <ButtonGroup>
      <IconButton variant="secondary" size="sm" label="One less" disabled={value <= 1} onClick={() => onChange(value - 1)}><Minus /></IconButton>
      <Input size="sm" aria-label="Quantity" inputMode="numeric" className="num w-10 flex-none! px-1 text-center font-semibold"
        value={draft ?? value} onFocus={e => e.currentTarget.select()} onChange={e => setDraft(e.target.value.replace(/\D/g, ''))} onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }} />
      <IconButton variant="secondary" size="sm" label="One more" onClick={() => onChange(value + 1)}><Plus /></IconButton>
    </ButtonGroup>
  );
}

const GOLD_DOT: Record<string, string> = { yellow: 'bg-gold', white: 'border border-line-strong bg-surface', rose: 'bg-danger/50' };
export function GoldColours({ colours }: { colours: string[] }) {
  return <>{colours.map(c => <span key={c} className="inline-flex items-center gap-1.5"><span className={cn('h-2 w-2 rounded-full', GOLD_DOT[c] ?? 'bg-ink-3')} />{cap(c)}</span>)}</>;
}

/** One labelled fact: small label on top, the value under it. */
function Fact({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className="mt-0.5 min-h-5 text-sm text-ink">{children}</dd>
    </div>
  );
}

function VendorFollowUps({ order, index, product, readOnly }: { order: Order; index: number; product: OrderProduct; readOnly?: boolean }) {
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
  if (readOnly && !list.length) return null;
  return (
    <div className="border-t border-line px-3 py-3 sm:px-4">
      <p className="mb-2 flex items-baseline gap-2 text-xs font-medium text-ink-2">Vendor follow-ups<span className="num font-normal text-ink-3">{list.length} of {MAX_VENDOR_FOLLOWUPS}</span></p>
      {list.length > 0 && (
        <ol className="relative mb-2.5 space-y-2 before:absolute before:bottom-1.5 before:left-[3px] before:top-1.5 before:w-px before:bg-line">
          {list.map((fu, i) => (
            <li key={i} className="relative flex flex-wrap gap-x-3 pl-4 text-sm">
              <span className="absolute left-0 top-[7px] h-[7px] w-[7px] rounded-full bg-ink-3 ring-2 ring-surface" />
              <span className="num w-16 shrink-0 text-ink-3" title={relDay(fu.date)}>{fmtDateShort(fu.date)}</span>
              <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-ink">{fu.notes}</span>
            </li>
          ))}
        </ol>
      )}
      {readOnly ? null : full ? <p className="text-xs text-ink-3">The maximum of {MAX_VENDOR_FOLLOWUPS} follow-ups has been reached.</p> : (
        <div className="flex max-w-xl gap-2">
          <Input size="sm" placeholder="What did the vendor say?" aria-label="Vendor follow-up" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }} />
          <Button size="sm" loading={busy} disabled={!text.trim()} onClick={add}>Add</Button>
        </div>
      )}
    </div>
  );
}

interface Props {
  order: Order; index: number; product: OrderProduct;
  lite?: ProductLite; full?: Product; facts?: LineFacts;
  stock: Map<string, StockGroup>;
  /** The order's combined need per stone, so a size shared by two products is flagged when together they run short. */
  needs: Map<string, DiamondRow>;
  onEdit: () => void;
}

export function ProductLineCard({ order, index, product, lite, full, facts, stock, needs, onEdit }: Props) {
  const [zoom, setZoom] = useState(false);
  const cancelled = !!product.isCancelled;
  const vendor = !!product.isVendorProduct;
  const temp = isTempLine(product);
  const received = product.stage === 'order_received';
  const title = lineTitle(product, lite);
  const colours = goldColourList(product);
  const lines = product.stoneLines ?? [];
  const totalPcs = lines.reduce((n, l) => n + piecesOf(l, product.quantity), 0);
  // The manufacturing run logged for this order, when there is one.
  const run = full?.manufacturingRuns?.find(r => String(r.orderMongoId) === order._id) ?? null;
  const href = lite ? `/products/${lite._id}` : null;
  const image = lineImage(product, lite);
  const images = [...new Set([image, ...(vendor ? [] : [lite?.referenceImageUrl ?? '', ...(full?.additionalImages ?? [])])].filter(Boolean))] as string[];
  const descriptor = vendor ? '' : temp ? product.newProductDescription || 'New piece' : [lite?.category, lite?.style].filter(Boolean).join(' · ') || product.newProductDescription || (lite ? 'No category yet' : 'Not in the catalogue');

  const remove = async () => {
    if (!(await confirm({ title: `Remove ${title} from this order?`, message: 'The line is deleted from the order. This cannot be undone.', danger: true, confirmLabel: 'Remove' }))) return;
    if (await removeLine(order, index)) toast.success(`${title} removed`);
  };

  const menu = (
    <Menu trigger={toggle => <IconButton label="More actions" onClick={toggle}><MoreHorizontal className="h-4 w-4" /></IconButton>}
      items={[
        { label: 'Edit', icon: <Pencil />, onSelect: onEdit },
        ...(href ? [{ label: 'Open in catalogue', icon: <ArrowUpRight />, onSelect: () => window.open(href, '_blank') }] : []),
        { label: 'Remove from order', icon: <Trash2 />, danger: true, onSelect: () => { void remove(); }, separatorBefore: true },
      ]} />
  );
  const name = vendor
    ? <span className="text-md font-semibold text-ink">{product.vendorDescription || product.productCode}</span>
    : href
      ? <Link href={href} onMouseEnter={() => prefetchProduct(lite!._id)} title="Open in the catalogue" className="code group/n inline-flex items-center gap-0.5 text-md font-semibold text-ink hover:underline">{title}<ArrowUpRight className="h-3.5 w-3.5 text-ink-3 group-hover/n:text-ink" /></Link>
      : <span className="code text-md font-semibold text-ink">{title}</span>;
  const lightbox = zoom && images.length > 0 && <ImageLightbox images={images} title={title} subtitle={vendor ? product.vendorDescription : descriptor} href={href} onClose={() => setZoom(false)} />;
  const picture = (cls: string, px: number) => (
    <button type="button" disabled={!images.length} onClick={() => setZoom(true)} aria-label={images.length ? `See ${title} bigger` : undefined}
      className={cn('group/img relative block shrink-0 overflow-hidden rounded-md border border-line transition-colors enabled:hover:border-line-strong', cls)}>
      <Thumb src={image} size={px} alt={title} className="h-full w-full" />
      {images.length > 0 && <span className="absolute bottom-1 right-1 hidden h-6 w-6 items-center justify-center rounded bg-surface/90 text-ink-2 shadow-lift group-hover/img:flex"><Expand className="h-3 w-3" /></span>}
    </button>
  );

  // ── Cancelled: one quiet row ────────────────────────────────────────────────
  if (cancelled) {
    return (
      <Card pad={false} id={`line-${index}`} className="scroll-mt-16 border-dashed">
        <div className="flex items-center gap-3 p-3 sm:px-4">
          <div className="opacity-60 grayscale">{picture('h-11 w-11', 96)}</div>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 [&_a]:line-through [&_a]:decoration-ink-3 [&_span]:decoration-ink-3"><span className="text-ink-2 line-through">{name}</span><Badge><Ban className="h-3 w-3" />Cancelled</Badge></p>
            <p className="mt-0.5 truncate text-xs text-ink-3">
              {[vendor ? product.vendorDesignCode : descriptor, `Qty ${product.quantity}`, [product.goldCarat, colours.map(cap).join(' + ')].filter(Boolean).join(' '), totalPcs ? `${fmtNum(totalPcs)} stones` : ''].filter(Boolean).join(' · ')}
              <span className="max-sm:hidden"> · not counted in progress, stones or closing</span>
            </p>
          </div>
          {menu}
        </div>
        {vendor && <VendorFollowUps order={order} index={index} product={product} readOnly />}
        {lightbox}
      </Card>
    );
  }

  const shortHere = received ? 0 : lines.reduce((n, l) => n + coverOf(piecesOf(l, product.quantity), lineKey(l), stock).short, 0);
  const sharedShort = !received && lines.some(l => { const row = needs.get(lineKey(l)); return !!row && coverOf(row.openPieces, row.key, stock).short > 0; });

  return (
    <Card pad={false} id={`line-${index}`} className="scroll-mt-16">
      <div className={cn('grid grid-cols-[72px_minmax(0,1fr)] gap-x-3 gap-y-3 p-3 sm:gap-x-4 sm:p-4', image ? 'sm:grid-cols-[148px_minmax(0,1fr)]' : 'sm:grid-cols-[72px_minmax(0,1fr)]')}>
        <div className="sm:row-span-2">{picture(cn('h-[72px] w-[72px]', image && 'sm:h-[148px] sm:w-[148px]'), 480)}</div>

        <div className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {name}
              {vendor && <Badge tone="violet">Vendor</Badge>}
              {temp && <Badge tone="warn">Temporary</Badge>}
              {vendor && product.vendorDesignCode && <span className="code text-sm text-ink-2">{product.vendorDesignCode}</span>}
              <StageBadge stage={product.stage} className="sm:hidden" />
            </p>
            {!vendor && <p className="mt-0.5 text-sm text-ink-2">{descriptor}{run && <span className="code ml-2 text-xs text-ink-3">Run {title}-{String(run.runNumber).padStart(3, '0')}</span>}</p>}
          </div>
          <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={onEdit} className="max-sm:hidden">Edit</Button>
          {menu}
        </div>

        <dl className="col-span-2 grid grid-cols-2 gap-x-5 gap-y-3 sm:col-span-1 sm:col-start-2 sm:grid-cols-4">
          <Fact label="Quantity"><Quantity value={product.quantity} onChange={n => { void patchLine(order, index, { quantity: n }); }} /></Fact>
          <Fact label="Gold">
            {product.goldCarat || colours.length
              ? <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 leading-7">{product.goldCarat && <span className="num font-semibold">{product.goldCarat}</span>}<GoldColours colours={colours} /></span>
              : <span className="leading-7 text-ink-3">Not chosen</span>}
          </Fact>
          {!vendor && !temp && (
            <Fact label="Gold weight">
              <span className="leading-7">
                {facts?.goldEach != null
                  ? <><span className="num font-semibold">{fmtG(facts.goldTotal)}</span>{product.quantity > 1 && <span className="num text-ink-3"> · {fmtG(facts.goldEach)} each</span>}</>
                  : facts?.otherWeights.length
                    ? <span className="text-ink-3">No {product.goldCarat || 'carat'} weight<span className="num -mt-1 block text-xs leading-4">{facts.otherWeights.map(w => `${w.carat} ${fmtG(w.grams)}`).join(' · ')} in catalogue</span></span>
                    : <span className="text-ink-3">Not in catalogue</span>}
              </span>
            </Fact>
          )}
          <Fact label="Stones">
            <span className="leading-7">
              {totalPcs > 0
                ? <><span className="num font-semibold">{fmtNum(totalPcs)} pcs</span>{facts?.stoneCt != null && <span className="num text-ink-3"> · {facts.ctIsEstimate ? '≈ ' : ''}{fmtCt(facts.stoneCt, 2)}</span>}</>
                : <span className="text-ink-3">None</span>}
            </span>
          </Fact>
          {!vendor && facts?.size && <Fact label="Size" className="col-span-2"><span className="line-clamp-2" title={facts.size}>{facts.size}</span></Fact>}
          {!vendor && facts?.version && <Fact label="Version" className="col-span-2"><span className={cn(facts.version.custom && 'text-warn')}>{facts.version.label}</span></Fact>}
          {product.findings && <Fact label="Findings" className="col-span-2">{product.findings}</Fact>}
          {full?.rhodiumInstruction && <Fact label="Rhodium" className="col-span-2">{full.rhodiumInstruction}</Fact>}
          {product.remarks && <Fact label="Remarks" className="col-span-2 sm:col-span-4"><span className="whitespace-pre-wrap">{product.remarks}</span></Fact>}
        </dl>
      </div>

      {temp && (
        <p className="border-t border-line px-3 py-2 text-xs text-ink-3 sm:px-4">
          On a temporary number until it has a design in the catalogue.{' '}
          <Link href={createDesignHref(order._id, product.productCode)} className="font-medium text-ink-2 underline-offset-2 hover:text-ink hover:underline">Create catalogue design</Link>
        </p>
      )}

      {isLegacyLine(product) && (
        <p className="border-t border-line px-3 py-2 text-xs text-ink-3 sm:px-4">
          Added before products had to be in the catalogue.{' '}
          <Link href={completeDetailsHref(order._id, product.productCode)} className="font-medium text-ink-2 underline-offset-2 hover:text-ink hover:underline">Complete product details</Link>
        </p>
      )}

      <div className="border-t border-line px-3 py-2.5 sm:px-4">
        <StageStepper stage={product.stage ?? 'cad'} onChange={stage => { void patchLine(order, index, { stage }); }} />
      </div>

      {lines.length > 0 && (
        <div className="border-t border-line">
          <div className="flex items-center justify-between gap-3 px-3 pb-1 pt-2.5 sm:px-4">
            <p className="flex items-baseline gap-2 text-xs font-medium text-ink-2">Stones<span className="num font-normal text-ink-3">{plural(lines.length, 'line')} · {fmtNum(totalPcs)} pcs</span></p>
            {received ? <span className="text-xs text-ink-3">Received, nothing more needed</span>
              : shortHere > 0 ? <span className="num text-xs font-semibold text-danger">{fmtNum(shortHere)} pcs short</span>
              : sharedShort ? <span className="text-xs font-medium text-warn">Short with the other products</span>
              : <span className="flex items-center gap-1 text-xs font-medium text-ok"><Check className="h-3.5 w-3.5" />In stock</span>}
          </div>
          <Table>
            <TableHeader>
              <TableRow className="border-line/70 hover:bg-transparent [&>th]:h-8 [&>th]:text-right [&>th]:text-xs [&>th]:font-normal [&>th]:text-ink-3">
                <TableHead className="pl-3 text-left! sm:pl-4">Stone</TableHead><TableHead className="max-sm:hidden">Per piece</TableHead><TableHead>Needed</TableHead><TableHead>In stock</TableHead><TableHead className="w-[88px] pr-3 sm:w-28 sm:pr-4">Short</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="num">
              {lines.map((l, i) => {
                const need = piecesOf(l, product.quantity);
                const c = coverOf(need, lineKey(l), stock);
                const row = needs.get(lineKey(l));
                const shared = !received && c.short === 0 && !!row && coverOf(row.openPieces, row.key, stock).short > 0;
                const colour = (l.colour ?? '').toUpperCase() || 'WHITE';
                return (
                  <TableRow key={i} className="h-9 border-line/70 text-right hover:bg-transparent">
                    <TableCell className="pl-3 text-left sm:pl-4"><span className="font-medium text-ink">{(l.shape ?? '').toUpperCase() || '—'}</span> <span className="code text-ink">{l.size ? canonSize(l.shape, l.size) : ''}</span>{colour !== 'WHITE' && <span className="text-ink-3"> · {colour}</span>}</TableCell>
                    <TableCell className="text-ink-3 max-sm:hidden">{l.piecesPerUnit ?? '—'}</TableCell>
                    <TableCell className="font-semibold text-ink">{need ? fmtNum(need) : '—'}</TableCell>
                    <TableCell className={cn(!received && c.short > 0 ? 'text-danger' : 'text-ink-2')}>{fmtNum(c.have)}</TableCell>
                    <TableCell className="pr-3 sm:pr-4">
                      {received || !need ? <span className="text-ink-3">—</span>
                        : c.short > 0 ? <span className="font-semibold text-danger">{fmtNum(c.short)}</span>
                        : shared ? <Tip label={`All products on this order need ${fmtNum(row!.openPieces)} of this stone together`}><span className="font-medium text-warn">shared</span></Tip>
                        : <Check className="ml-auto h-3.5 w-3.5 text-ok" aria-label="In stock" />}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {vendor && <VendorFollowUps order={order} index={index} product={product} />}
      {lightbox}
    </Card>
  );
}
