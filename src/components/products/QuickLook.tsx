'use client';
// Quick look: a side preview of one design, so people can check a piece (and move to the next) without leaving the list.
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown, ChevronUp, Copy, CopyPlus, Maximize2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useProduct } from '@/lib/client';
import { fmtDateShort, imageUrl, plural, timeAgo, type ProductLite, type StoneLine } from '@/lib/domain';
import { Badge, Button, IconButton, Kbd, LinkButton, Segmented, Skeleton, Tip } from '@/components/kit';
import { buttonVariants } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Thumb } from '@/components/domain';
import { StatusMenu, copyCode } from './catalogue';
import { GOLD_KEYS, grams, stoneText } from './model';

function Fact({ label, children, mono, className }: { label: string; children: ReactNode; mono?: boolean; className?: string }) {
  const empty = children == null || children === '' || children === false;
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className={cn('mt-0.5 truncate text-sm', empty ? 'text-muted-foreground/70' : 'text-ink', mono && !empty && 'code')} title={typeof children === 'string' ? children : undefined}>{empty ? '—' : children}</dd>
    </div>
  );
}

const DIAMOND = new Set(['Diamond', 'Colored Diamond']);

function StoneTable({ lines }: { lines: StoneLine[] }) {
  const th = 'h-7 px-2 text-xs font-medium text-muted-foreground', td = 'h-7 px-2 py-0 text-xs';
  return (
    <div className="overflow-hidden rounded-md border">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={th}>Stone</TableHead><TableHead className={th}>Size</TableHead><TableHead className={th}>Colour</TableHead>
            <TableHead className={cn(th, 'text-right')}>Pcs</TableHead><TableHead className={cn(th, 'text-right')}>Ct</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((l, i) => (
            <TableRow key={l._id ?? i} className="hover:bg-transparent">
              <TableCell className={cn(td, 'text-foreground')} title={[l.setting, l.remarks].filter(Boolean).join(' · ') || undefined}>
                {l.shape || '—'}{l.stoneType && !DIAMOND.has(l.stoneType) && <span className="ml-1 text-muted-foreground">{l.stoneType}</span>}{l.stoneType === 'Colored Diamond' && <span className="ml-1 text-muted-foreground">coloured</span>}
              </TableCell>
              <TableCell className={cn(td, 'code text-ink-2')}>{l.size || '—'}</TableCell>
              <TableCell className={cn(td, 'text-ink-2')}>{l.colour || '—'}</TableCell>
              <TableCell className={cn(td, 'num text-right')}>{l.count ?? '—'}</TableCell>
              <TableCell className={cn(td, 'num text-right')}>{l.totalWeight != null ? grams(l.totalWeight) : '—'}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export default function QuickLook({ p, index, total, onPrev, onNext, onClose, onDuplicate, className }:
  { p: ProductLite; index: number; total: number; onPrev?: () => void; onNext?: () => void; onClose: () => void; onDuplicate: (p: ProductLite) => void; className?: string }) {
  const { data: full, error } = useProduct(p._id);
  // Which picture is showing, remembered per design so moving to the next one starts on its CAD sheet again.
  const [pick, setPick] = useState<{ id: string; which: 'cad' | 'ref' } | null>(null);
  const hasBoth = !!p.cadImageUrl && !!p.referenceImageUrl;
  const which = pick?.id === p._id ? pick.which : p.cadImageUrl ? 'cad' : 'ref';
  const src = which === 'cad' ? p.cadImageUrl : p.referenceImageUrl;
  const href = `/products/${p._id}`;
  const lines = full?._id === p._id ? full.stoneLines ?? [] : null;
  const fullNow = full?._id === p._id ? full : null;
  const dia = stoneText(p.totalDiamondPcs, p.totalDiamondWeight), cs = stoneText(p.totalColourstonePcs, p.totalColourStoneWeight);
  const tags = p.styles ?? [];

  return (
    <aside aria-label={`Quick look: ${p.designNumber}`} className={cn('flex flex-col bg-surface', className)}>
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border pl-4 pr-2">
        <Link href={href} className="code truncate text-md font-semibold text-ink underline-offset-2 hover:underline" title={p.queueCode || p.designNumber}>{p.designNumber}</Link>
        <IconButton size="xs" label="Copy design number" onClick={() => copyCode(p)} className="text-muted-foreground"><Copy className="size-3.5" /></IconButton>
        <span className="num ml-auto shrink-0 text-xs text-ink-3">{index + 1} of {total}</span>
        <div className="flex shrink-0 items-center">
          <IconButton label="Previous design (←)" disabled={!onPrev} onClick={onPrev}><ChevronUp className="h-4 w-4" /></IconButton>
          <IconButton label="Next design (→)" disabled={!onNext} onClick={onNext}><ChevronDown className="h-4 w-4" /></IconButton>
          <IconButton label="Close (Esc)" onClick={onClose}><X className="h-4 w-4" /></IconButton>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="p-4 pb-0">
          <div className="group/img relative overflow-hidden rounded-lg border border-border bg-white">
            <Thumb key={src} src={src} size={1000} alt={`${p.designNumber} ${which === 'cad' ? 'CAD sheet' : 'reference'}`} className="aspect-[4/3] w-full" />
            {src && (
              <Tip label="Open the image full size">
                <a href={imageUrl(src, 2000)} target="_blank" rel="noreferrer" aria-label="Open the image full size"
                  className={cn(buttonVariants({ variant: 'outline', size: 'icon-sm' }), 'absolute top-2 right-2 bg-card/95 opacity-0 transition-opacity group-hover/img:opacity-100 focus-visible:opacity-100')}>
                  <Maximize2 className="size-3.5" />
                </a>
              </Tip>
            )}
            {hasBoth && (
              <Segmented size="sm" className="absolute bottom-2 left-2 rounded-md bg-card/95" value={which} onChange={k => setPick({ id: p._id, which: k })}
                options={[{ value: 'cad', label: 'CAD' }, { value: 'ref', label: 'Reference' }]} />
            )}
          </div>
        </div>

        <div className="flex items-start justify-between gap-3 px-4 pt-3">
          <div className="min-w-0">
            <p className="truncate text-base font-medium text-ink">{[p.category, p.style].filter(Boolean).join(' · ') || <span className="font-normal text-ink-3">No category yet</span>}</p>
            {p.queueCode && <p className="code mt-0.5 truncate text-xs text-ink-3" title="Queue code">{p.queueCode}</p>}
          </div>
          <StatusMenu p={p} align="end" className="mx-0 mt-0.5 shrink-0 border px-2" />
        </div>
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1 px-4 pt-2.5">
            {tags.map(t => <Badge key={t} className="rounded-md">{t}</Badge>)}
          </div>
        )}

        <Separator className="mx-4 mt-4 w-auto" />
        <dl className="mx-4 grid grid-cols-3 gap-x-4 gap-y-3 pt-3.5">
          <Fact label="Size">{p.size}</Fact>
          <Fact label="Look size">{p.lookSize}</Fact>
          <Fact label="Distinctiveness">{p.distinctiveness != null ? `${p.distinctiveness} of 5` : null}</Fact>
          {GOLD_KEYS.map(([label, k]) => <Fact key={k} label={`Gold ${label}`}>{p.goldWeights?.[k] != null ? <span className="num">{grams(p.goldWeights[k])} g</span> : null}</Fact>)}
          <Fact label="Diamonds"><span className="num">{dia}</span></Fact>
          <Fact label="Colour stones"><span className="num">{cs}</span></Fact>
          <Fact label="Versions"><span className="num">{p.versionCount + 1}</span></Fact>
        </dl>

        <Separator className="mx-4 mt-4 w-auto" />
        <section className="mx-4 pt-3.5">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-semibold text-ink">Stone lines</h3>
            <span className="num text-xs text-ink-3">{p.stoneLineCount ? plural(p.stoneLineCount, 'line') : ''}</span>
          </div>
          {lines ? (lines.length ? <StoneTable lines={lines} /> : <p className="text-sm text-ink-3">No stone lines recorded.</p>)
            : error ? <p className="text-sm text-ink-3">Stone lines could not be loaded. Open the design to see them.</p>
            : p.stoneLineCount === 0 ? <p className="text-sm text-ink-3">No stone lines recorded.</p>
            : <div className="space-y-1.5">{Array.from({ length: Math.min(p.stoneLineCount || 2, 5) }, (_, i) => <Skeleton key={i} className="h-6" />)}</div>}
        </section>

        {fullNow && (fullNow.rhodiumInstruction || fullNow.remarks) && (
          <section className="mx-4 mt-4 space-y-3 border-t pt-3.5">
            {fullNow.rhodiumInstruction && <div><p className="text-xs text-ink-3">Rhodium</p><p className="mt-0.5 text-sm text-ink">{fullNow.rhodiumInstruction}</p></div>}
            {fullNow.remarks && <div><p className="text-xs text-ink-3">Remarks</p><p className="mt-0.5 whitespace-pre-wrap text-sm text-ink">{fullNow.remarks}</p></div>}
          </section>
        )}

        <p className="num mx-4 mb-4 mt-4 border-t border-border pt-3 text-xs text-ink-3">
          Added {fmtDateShort(p.createdAt)} · updated {timeAgo(p.updatedAt || p.createdAt)}
          {p.runCount > 0 && <> · made {plural(p.runCount, 'time')}</>}
          {p.linkCount > 0 && <> · {plural(p.linkCount, 'linked design')}</>}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-border px-4 py-2.5">
        <LinkButton href={href} variant="primary" icon={<ArrowUpRight className="h-4 w-4" />}>Open<Kbd className="ml-1 border border-primary-foreground/25 bg-transparent text-primary-foreground/80">↵</Kbd></LinkButton>
        <Button icon={<CopyPlus className="h-3.5 w-3.5" />} onClick={() => onDuplicate(p)}>Duplicate</Button>
        <span className="ml-auto hidden items-center gap-1 text-xs text-ink-3 sm:flex"><Kbd>←</Kbd><Kbd>→</Kbd> next<Kbd className="ml-1.5">X</Kbd> select</span>
      </div>
    </aside>
  );
}
