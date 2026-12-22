'use client';
// Building blocks of the catalogue list: card, table row, quick-action menu, status changes and CSV export.
import Link from 'next/link';
import { Copy, CopyPlus, ExternalLink, MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, keys, mutate, patchProductLite, prefetchProduct, refresh } from '@/lib/client';
import { PRODUCT_STATUSES } from '@/lib/catalog';
import { STATUS_TONE, downloadCsv, fmtCt, plural, timeAgo, todayInput, type Product, type ProductLite } from '@/lib/domain';
import { IconButton, Menu, toast, toneDot, type MenuItem } from '@/components/ui';
import { StatusBadge, Thumb } from '@/components/domain';

// ── Status changes (one or many) ──────────────────────────────────────────────

async function pool<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (i < items.length) await run(items[i++]); }));
}

async function writeStatuses(targets: { id: string; status: string }[]) {
  for (const t of targets) patchProductLite(t.id, { status: t.status }); // show it straight away
  let failed = 0, firstError: unknown;
  await pool(targets, 4, async t => {
    try { const saved = await api<Product>(`/api/products/${t.id}`, { method: 'PUT', body: { status: t.status } }); void mutate(keys.product(t.id), saved, { revalidate: false }); }
    catch (e) { failed++; firstError ??= e; }
  });
  await refresh(keys.products);
  if (failed) throw new Error(failed === targets.length && targets.length === 1 && firstError instanceof Error ? firstError.message : `${plural(failed, 'design')} could not be updated. Please try again.`);
}

/** Set the status of one or many products: instant in the list, saved in the background, with Undo. */
export async function changeStatus(products: ProductLite[], status: string) {
  const targets = products.filter(p => (p.status || 'Pending') !== status);
  if (!targets.length) { toast.info(products.length === 1 ? `Already ${status}` : `All of them are already ${status}`); return; }
  try {
    await writeStatuses(targets.map(p => ({ id: p._id, status })));
    toast.success(targets.length === 1 ? `${targets[0].designNumber} marked ${status}` : `${plural(targets.length, 'design')} marked ${status}`, {
      label: 'Undo',
      onClick: () => { writeStatuses(targets.map(p => ({ id: p._id, status: p.status || 'Pending' }))).then(() => toast.info('Status put back'), e => toast.error(e)); },
    });
  } catch (e) { toast.error(e); }
}

export const statusItems = (current: string | undefined, onPick: (status: string) => void, first = true): MenuItem[] =>
  PRODUCT_STATUSES.map((s, i) => ({
    label: s, active: (current || 'Pending') === s, separatorBefore: first && i === 0, onSelect: () => onPick(s),
    icon: <span className="flex h-4 w-4 items-center justify-center"><span className={cn('h-2 w-2 rounded-full', toneDot(STATUS_TONE[s] ?? 'neutral'))} /></span>,
  }));

// ── CSV ───────────────────────────────────────────────────────────────────────

export function exportProducts(products: ProductLite[], name = 'products') {
  downloadCsv(`${name}-${todayInput()}.csv`, [
    ['Design number', 'Category', 'Style', 'Queue code', 'Size', 'Look size', 'Status', 'Styles', 'Distinctiveness', 'Gold 9kt (g)', 'Gold 14kt (g)', 'Gold 18kt (g)',
      'Diamond pcs', 'Diamond ct', 'Colour stone pcs', 'Colour stone ct', 'Versions', 'CAD image', 'Reference image', 'Created', 'Updated'],
    ...products.map(p => [p.designNumber, p.category, p.style, p.queueCode, p.size, p.lookSize, p.status, (p.styles ?? []).join('; '), p.distinctiveness,
      p.goldWeights?.nineKt, p.goldWeights?.fourteenKt, p.goldWeights?.eighteenKt, p.totalDiamondPcs, p.totalDiamondWeight, p.totalColourstonePcs, p.totalColourStoneWeight,
      p.versionCount + 1, p.cadImageUrl, p.referenceImageUrl, p.createdAt?.slice(0, 10), p.updatedAt?.slice(0, 10)]),
  ]);
  toast.success(`${plural(products.length, 'design')} exported`);
}

// ── Shared bits ───────────────────────────────────────────────────────────────

export interface ItemActions {
  selected: boolean;
  /** true while anything is selected: checkboxes stay visible */
  selecting: boolean;
  onSelect: (id: string, shift: boolean) => void;
  onDuplicate: (p: ProductLite) => void;
  onOpen: (p: ProductLite) => void;
}

const g = (n?: number) => (n == null ? null : `${+n.toFixed(3)}`);
export function goldText(p: ProductLite): string {
  const w = p.goldWeights;
  return [['9kt', w?.nineKt], ['14kt', w?.fourteenKt], ['18kt', w?.eighteenKt]].filter(x => x[1] != null).map(([k, v]) => `${k} ${g(v as number)} g`).join(' · ');
}
export function diamondText(p: ProductLite): string {
  if (!p.totalDiamondPcs && !p.totalDiamondWeight) return '';
  return [p.totalDiamondPcs ? `${p.totalDiamondPcs} pcs` : '', p.totalDiamondWeight ? fmtCt(p.totalDiamondWeight) : ''].filter(Boolean).join(' · ');
}

function copyCode(p: ProductLite) {
  navigator.clipboard.writeText(p.designNumber).then(() => toast.success(`${p.designNumber} copied`), () => toast.error('Could not copy. Select the number and copy it by hand.'));
}

function QuickMenu({ p, a, className }: { p: ProductLite; a: ItemActions; className?: string }) {
  const items: MenuItem[] = [
    { label: 'Open', icon: <ExternalLink />, onSelect: () => a.onOpen(p) },
    { label: 'Duplicate', icon: <CopyPlus />, onSelect: () => a.onDuplicate(p) },
    { label: 'Copy design number', icon: <Copy />, onSelect: () => copyCode(p) },
    ...statusItems(p.status, s => void changeStatus([p], s)),
  ];
  return <Menu items={items} trigger={toggle => <IconButton label={`Actions for ${p.designNumber}`} onClick={toggle} className={className}><MoreHorizontal className="h-4 w-4" /></IconButton>} />;
}

function SelectBox({ p, a, className }: { p: ProductLite; a: ItemActions; className?: string }) {
  return (
    <input type="checkbox" aria-label={`Select ${p.designNumber}`} checked={a.selected} onChange={() => {}} onClick={e => { e.stopPropagation(); a.onSelect(p._id, e.shiftKey); }}
      className={cn('h-4 w-4 cursor-pointer rounded border-line-strong accent-[rgb(var(--brand))]', className)} />
  );
}

// ── Grid card ─────────────────────────────────────────────────────────────────

export function ProductCard({ p, a }: { p: ProductLite; a: ItemActions }) {
  const gold = goldText(p), dia = diamondText(p);
  return (
    <div onMouseEnter={() => prefetchProduct(p._id)}
      className={cn('card group relative flex flex-col overflow-hidden transition-shadow hover:shadow-lift', a.selected && 'ring-2 ring-brand')}>
      <Link href={`/products/${p._id}`} onFocus={() => prefetchProduct(p._id)} className="flex flex-1 flex-col focus-visible:outline-none">
        <Thumb src={p.cadImageUrl || p.referenceImageUrl} size={360} alt={p.designNumber} className="aspect-square w-full border-b border-line" />
        <div className="flex flex-1 flex-col gap-1 p-2.5">
          <div className="flex items-start justify-between gap-1.5">
            <span className="code min-w-0 truncate text-base font-semibold text-ink group-hover:text-brand" title={p.queueCode || p.designNumber}>{p.designNumber}</span>
            <StatusBadge status={p.status} />
          </div>
          <p className="truncate text-sm text-ink-2">{[p.category, p.style].filter(Boolean).join(' · ') || <span className="text-ink-3">No category yet</span>}</p>
          {(p.size || p.lookSize) && (
            <p className="flex items-center gap-1.5 truncate text-xs text-ink-3">
              {p.size && <span className="num truncate">{/^\d/.test(p.size) ? `Size ${p.size}` : p.size}</span>}
              {p.size && p.lookSize && <span>·</span>}
              {p.lookSize && <span className="shrink-0">{p.lookSize} look</span>}
            </p>
          )}
          {(gold || dia) && <p className="num truncate text-xs text-ink-3" title={[gold, dia].filter(Boolean).join(' · ')}>{[gold, dia].filter(Boolean).join(' · ')}</p>}
        </div>
      </Link>
      <span className={cn('absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-md bg-surface/95 shadow-card transition-opacity',
        a.selected || a.selecting ? 'opacity-100' : 'opacity-0 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100')}>
        <SelectBox p={p} a={a} />
      </span>
      <span className="absolute right-2 top-2 rounded-md bg-surface/95 opacity-0 shadow-card transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
        <QuickMenu p={p} a={a} />
      </span>
    </div>
  );
}

// ── Table ─────────────────────────────────────────────────────────────────────

export const TABLE_COLUMNS = 12;

export function ProductTableHead({ allSelected, onToggleAll }: { allSelected: boolean; onToggleAll: () => void }) {
  return (
    <thead>
      <tr>
        <th className="w-9 !pr-0"><input type="checkbox" aria-label="Select all" checked={allSelected} onChange={onToggleAll} className="h-4 w-4 cursor-pointer rounded border-line-strong align-middle accent-[rgb(var(--brand))]" /></th>
        <th className="w-12 !px-0" />
        <th>Design number</th><th>Category</th><th>Style</th><th>Size</th><th>Look size</th>
        <th className="r" title="Gold weight in grams: 9kt / 14kt / 18kt">Gold g 9/14/18</th>
        <th className="r">Dia pcs</th><th className="r">Dia ct</th>
        <th>Status</th><th className="r">Updated</th>
      </tr>
    </thead>
  );
}

const dash = <span className="text-ink-3">—</span>;

export function ProductRow({ p, a }: { p: ProductLite; a: ItemActions }) {
  const w = p.goldWeights;
  return (
    <tr onMouseEnter={() => prefetchProduct(p._id)} onClick={() => a.onOpen(p)} className={cn('cursor-pointer', a.selected && '[&>td]:bg-brand-soft/60')}>
      <td className="!pr-0" onClick={e => e.stopPropagation()}><SelectBox p={p} a={a} className="align-middle" /></td>
      <td className="!px-0 !py-1"><Thumb src={p.cadImageUrl || p.referenceImageUrl} size={96} className="h-10 w-10 rounded-md border border-line" /></td>
      <td>
        <span className="flex items-center gap-1">
          <Link href={`/products/${p._id}`} onClick={e => e.stopPropagation()} className="code font-semibold text-ink hover:text-brand" title={p.queueCode || undefined}>{p.designNumber}</Link>
          <span onClick={e => e.stopPropagation()}><QuickMenu p={p} a={a} className="!h-6 !w-6" /></span>
        </span>
      </td>
      <td className="max-w-[130px] truncate" title={p.category}>{p.category || dash}</td>
      <td className="max-w-[150px] truncate" title={p.style}>{p.style || dash}</td>
      <td className="num max-w-[130px] truncate" title={p.size ?? undefined}>{p.size || dash}</td>
      <td className="whitespace-nowrap">{p.lookSize || dash}</td>
      <td className="r whitespace-nowrap">{w?.nineKt == null && w?.fourteenKt == null && w?.eighteenKt == null ? dash : `${g(w?.nineKt) ?? '—'} / ${g(w?.fourteenKt) ?? '—'} / ${g(w?.eighteenKt) ?? '—'}`}</td>
      <td className="r">{p.totalDiamondPcs || dash}</td>
      <td className="r">{p.totalDiamondWeight ? +p.totalDiamondWeight.toFixed(3) : dash}</td>
      <td onClick={e => e.stopPropagation()}>
        <Menu align="start" items={statusItems(p.status, s => void changeStatus([p], s), false)}
          trigger={toggle => <button type="button" onClick={toggle} title="Change status" className="rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"><StatusBadge status={p.status} /></button>} />
      </td>
      <td className="r whitespace-nowrap text-ink-3" title={p.updatedAt}>{timeAgo(p.updatedAt || p.createdAt)}</td>
    </tr>
  );
}
