'use client';
// Building blocks of the catalogue list: card, table row, quick-action menu, status changes and CSV export.
import { Fragment, memo, type MouseEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, CopyPlus, ExternalLink, MoreHorizontal, PanelRight, SquareCheck } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, keys, mutate, patchProductLite, prefetchProduct, refresh } from '@/lib/client';
import { PRODUCT_STATUSES } from '@/lib/catalog';
import { STATUS_TONE, downloadCsv, plural, timeAgo, todayInput, type Product, type ProductLite } from '@/lib/domain';
import { Button, Card, Menu, toast, toneDot, type MenuItem } from '@/components/kit';
import { Checkbox } from '@/components/ui/checkbox';
import { TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Thumb } from '@/components/domain';
import { goldText, grams, stoneText, type Density, type SortCol, type SortState } from './model';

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
    icon: <span className="flex h-4 w-4 items-center justify-center"><span className={cn('size-2 rounded-full', toneDot(STATUS_TONE[s] ?? 'neutral'))} /></span>,
  }));

/** Status as a coloured dot and plain text: quieter than a pill when it repeats on every card and row. */
export function StatusDot({ status, label = true, full, className }: { status?: string; label?: boolean; /** never shorten the text (tables size the column to it) */ full?: boolean; className?: string }) {
  const s = status || 'Pending';
  return (
    <span title={label ? undefined : s} className={cn('inline-flex min-w-0 items-center gap-1.5 text-xs', s === 'Pending' ? 'text-muted-foreground' : 'text-ink-2', className)}>
      <span className={cn('size-1.5 shrink-0 rounded-full', toneDot(STATUS_TONE[s] ?? 'neutral'))} />
      {label ? <span className={full ? 'whitespace-nowrap' : 'truncate'}>{s}</span> : <span className="sr-only">{s}</span>}
    </span>
  );
}

/** The status, as a button that opens the list of statuses. */
export function StatusMenu({ p, className, align = 'start' }: { p: ProductLite; className?: string; align?: 'start' | 'end' }) {
  return (
    <Menu align={align} items={statusItems(p.status, s => void changeStatus([p], s), false)}
      trigger={() => (
        <Button variant="ghost" size="xs" title="Change status" aria-label={`Status of ${p.designNumber}: ${p.status || 'Pending'}. Change status`} className={cn('-mx-1.5 gap-1 px-1.5 font-normal', className)}>
          <StatusDot status={p.status} full /><ChevronDown className="size-3 text-muted-foreground" />
        </Button>
      )} />
  );
}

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

export function copyCode(p: Pick<ProductLite, 'designNumber'>) {
  navigator.clipboard.writeText(p.designNumber).then(() => toast.success(`${p.designNumber} copied`), () => toast.error('Could not copy. Select the number and copy it by hand.'));
}

// ── Shared bits ───────────────────────────────────────────────────────────────

/** What a card or row can ask the page to do. The object is stable, so cards only re-render when their own data changes. */
export interface ListHandlers {
  /** plain click on a card or row: quick look, or select while selecting */
  onActivate: (p: ProductLite, e: MouseEvent) => void;
  onSelect: (id: string, shift: boolean) => void;
  onPeek: (p: ProductLite) => void;
  onDuplicate: (p: ProductLite) => void;
  onOpen: (p: ProductLite) => void;
}
interface ItemProps { p: ProductLite; selected: boolean; /** true while anything is selected: checkboxes stay visible */ selecting: boolean; /** shown in the quick look */ active: boolean; h: ListHandlers }

function QuickMenu({ p, selected, h, className }: { p: ProductLite; selected: boolean; h: ListHandlers; className?: string }) {
  const items: MenuItem[] = [
    { label: 'Quick look', icon: <PanelRight />, hint: 'Space', onSelect: () => h.onPeek(p) },
    { label: 'Open', icon: <ExternalLink />, hint: '↵', onSelect: () => h.onOpen(p) },
    { label: 'Duplicate', icon: <CopyPlus />, onSelect: () => h.onDuplicate(p) },
    { label: 'Copy design number', icon: <Copy />, onSelect: () => copyCode(p) },
    { label: selected ? 'Deselect' : 'Select', icon: <SquareCheck />, hint: 'X', onSelect: () => h.onSelect(p._id, false) },
    ...statusItems(p.status, s => void changeStatus([p], s)),
  ];
  return (
    <Menu items={items} trigger={() => (
      <Button variant="ghost" size="xs" aria-label={`Actions for ${p.designNumber}`} title={`Actions for ${p.designNumber}`} className={cn('size-6 p-0 text-muted-foreground aria-expanded:bg-muted aria-expanded:text-foreground', className)}>
        <MoreHorizontal className="size-4" />
      </Button>
    )} />
  );
}

/** Selection tick (shadcn Checkbox). The click is handled here so shift-click can select a range. */
function SelectBox({ p, selected, h, className }: { p: ProductLite; selected: boolean; h: ListHandlers; className?: string }) {
  return (
    <Checkbox checked={selected} aria-label={`Select ${p.designNumber}`} title="Select (shift-click selects a range)"
      onClick={e => { e.preventDefault(); e.stopPropagation(); h.onSelect(p._id, e.shiftKey); }}
      className={cn('size-[18px] rounded-[5px] border-line-strong bg-card after:hidden dark:bg-card', className)} />
  );
}

const dash = <span className="text-muted-foreground/70">—</span>;

// ── Grid card ─────────────────────────────────────────────────────────────────

/** The text half of a card. */
function CardText({ p, density }: { p: ProductLite; density: Density }) {
  const gold = goldText(p), dia = stoneText(p.totalDiamondPcs, p.totalDiamondWeight), cs = stoneText(p.totalColourstonePcs, p.totalColourStoneWeight);
  const kind = [p.category, p.style].filter(Boolean).join(' · ');
  if (density === 'compact') {
    const facts = [dia, gold, p.size, p.lookSize].filter(Boolean).join(' · ');
    return (
      <div className="flex flex-col gap-0.5 px-2.5 py-2">
        <div className="flex items-center justify-between gap-2">
          <span className="code min-w-0 truncate text-sm font-semibold text-foreground" title={p.queueCode || p.designNumber}>{p.designNumber || '—'}</span>
          <StatusDot status={p.status} label={false} />
        </div>
        <p className="truncate text-xs text-ink-2" title={kind}>{kind || <span className="text-muted-foreground">No category</span>}</p>
        <p className="num truncate text-2xs text-muted-foreground" title={facts}>{facts || '—'}</p>
      </div>
    );
  }
  const rows: [string, string][] = [];
  if (dia) rows.push(['Diamonds', dia]);
  if (cs) rows.push(['Colour st.', cs]);
  if (gold) rows.push(['Gold', gold]);
  if (p.size) rows.push(['Size', p.size]);
  if (p.lookSize) rows.push(['Look', p.lookSize]);
  return (
    <div className="flex flex-1 flex-col px-3 pt-2.5 pb-3">
      <div className="flex items-center justify-between gap-2">
        <span className="code shrink-0 text-base font-semibold text-foreground" title={p.queueCode || p.designNumber}>{p.designNumber || '—'}</span>
        <StatusDot status={p.status} />
      </div>
      <p className="mt-0.5 truncate text-sm text-ink-2" title={kind}>{kind || <span className="text-muted-foreground">No category yet</span>}</p>
      {/* Only what is recorded is listed: a column of dashes says nothing. */}
      {rows.length > 0 ? (
        <dl className="mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-t pt-2.5 text-xs">
          {rows.map(([label, value]) => <Fragment key={label}><dt className="text-muted-foreground">{label}</dt><dd className="num min-w-0 truncate text-foreground" title={value}>{value}</dd></Fragment>)}
        </dl>
      ) : <p className="mt-2.5 border-t pt-2.5 text-xs text-muted-foreground">No stones, gold or size recorded yet</p>}
    </div>
  );
}

export const ProductCard = memo(function ProductCard({ p, selected, selecting, active, h, density }: ItemProps & { density: Density }) {
  return (
    <Card pad={false} data-pid={p._id} onMouseEnter={() => prefetchProduct(p._id)}
      className={cn('group relative flex scroll-mt-44 scroll-mb-24 flex-col overflow-visible transition-[border-color,box-shadow] duration-100',
        active ? 'border-foreground ring-1 ring-foreground' : selected ? 'border-muted-foreground' : 'hover:border-line-strong')}>
      <Link href={`/products/${p._id}`} onFocus={() => prefetchProduct(p._id)} onClick={e => h.onActivate(p, e)} onDoubleClick={() => h.onOpen(p)} draggable={false}
        className="flex flex-1 flex-col rounded-[9px] outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
        <Thumb src={p.cadImageUrl || p.referenceImageUrl} size={density === 'compact' ? 320 : 480} alt="" className="aspect-[4/3] w-full rounded-t-[9px] border-b" />
        <CardText p={p} density={density} />
      </Link>
      <span className={cn('absolute top-2 left-2 flex transition-opacity', selected || selecting ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100')}>
        <SelectBox p={p} selected={selected} h={h} />
      </span>
      <span className="absolute top-1.5 right-1.5 rounded-md border bg-card/90 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 has-aria-expanded:opacity-100 [@media(hover:none)]:opacity-100">
        <QuickMenu p={p} selected={selected} h={h} />
      </span>
      {selected && <span className="pointer-events-none absolute inset-0 rounded-[9px] bg-foreground/[0.04]" />}
    </Card>
  );
});

// ── Group header (grid and table) ─────────────────────────────────────────────

export function GroupHead({ label, total, split, open, onToggle, className }: { label: string; total: number; split: { label: string; count: number }[]; open: boolean; onToggle: () => void; className?: string }) {
  return (
    <Button variant="ghost" onClick={onToggle} aria-expanded={open} data-group-head className={cn('h-9 w-full justify-start gap-2 rounded-none px-0 text-left font-normal hover:bg-transparent aria-expanded:bg-transparent dark:hover:bg-transparent', className)}>
      <ChevronRight className={cn('size-3.5 text-muted-foreground transition-transform', open && 'rotate-90')} />
      <span className="shrink-0 text-sm font-semibold text-foreground">{label}</span>
      <span className="num shrink-0 text-xs text-muted-foreground">{total}</span>
      {split.length > 0 && (
        <span className="num ml-2 hidden min-w-0 items-center gap-x-3 truncate text-xs text-muted-foreground sm:flex">
          {split.slice(0, 6).map(s => <span key={s.label} className="shrink-0">{s.label} <span className="text-ink-2">{s.count}</span></span>)}
          {split.length > 6 && <span className="shrink-0">+{split.length - 6} more</span>}
        </span>
      )}
    </Button>
  );
}

// ── Table (shadcn Table parts; the page wraps them in <Table>) ────────────────

interface Column { id: SortCol; label: string; title?: string; right?: boolean; first?: SortState['dir'] }
const COLUMNS: Column[] = [
  { id: 'category', label: 'Category' }, { id: 'style', label: 'Style' }, { id: 'look', label: 'Look' }, { id: 'size', label: 'Size' },
  { id: 'g9', label: '9kt g', title: 'Gold weight at 9kt, grams', right: true, first: 'desc' }, { id: 'g14', label: '14kt g', title: 'Gold weight at 14kt, grams', right: true, first: 'desc' },
  { id: 'g18', label: '18kt g', title: 'Gold weight at 18kt, grams', right: true, first: 'desc' },
  { id: 'diaPcs', label: 'Dia pcs', title: 'Diamond pieces', right: true, first: 'desc' }, { id: 'diaCt', label: 'Dia ct', title: 'Diamond carats', right: true, first: 'desc' },
  { id: 'csPcs', label: 'CS pcs', title: 'Colour stone pieces', right: true, first: 'desc' }, { id: 'csCt', label: 'CS ct', title: 'Colour stone carats', right: true, first: 'desc' },
  { id: 'status', label: 'Status' }, { id: 'updated', label: 'Updated', right: true, first: 'desc' },
];
export const TABLE_COLUMNS = COLUMNS.length + 2;

/** Header cell look shared by every column: 36px, small muted label, stuck to the top of the scrolling table. */
const TH = 'sticky top-0 z-10 h-9 border-b bg-card px-2.5 text-xs font-medium text-muted-foreground';
const TD = 'h-11 border-b px-2.5 py-0 text-sm';

function SortButton({ label, title, on, dir, right, onClick }: { label: string; title?: string; on: boolean; dir: SortState['dir']; right?: boolean; onClick: () => void }) {
  const Arrow = dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <Button variant="ghost" size="xs" title={`${title ?? label}: click to sort`} onClick={onClick}
      className={cn('-mx-1.5 gap-1 px-1.5 font-medium text-muted-foreground', on && 'text-foreground', right && 'flex-row-reverse')}>
      {label}{on && <Arrow className="size-3" />}
    </Button>
  );
}

export function ProductTableHead({ allSelected, someSelected, onToggleAll, sort, onSort }: { allSelected: boolean; someSelected: boolean; onToggleAll: () => void; sort: SortState; onSort: (s: SortState) => void }) {
  return (
    <TableHeader>
      <TableRow className="border-0 hover:bg-transparent">
        <TableHead className={cn(TH, 'left-0 z-20 p-0')} aria-sort={sort.col === 'num' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
          <div className="flex h-9 items-center gap-2.5 border-r px-3">
            <Checkbox checked={allSelected ? true : someSelected ? 'indeterminate' : false} aria-label="Select all" title="Select all" onClick={e => { e.preventDefault(); onToggleAll(); }}
              className={cn('size-[18px] rounded-[5px] border-line-strong bg-card after:hidden dark:bg-card', 'before:hidden before:h-0.5 before:w-2 before:rounded-full before:bg-primary-foreground data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:before:block data-[state=indeterminate]:[&_svg]:hidden dark:data-[state=indeterminate]:bg-primary')} />
            <SortButton label="Design number" on={sort.col === 'num'} dir={sort.dir} onClick={() => onSort({ col: 'num', dir: sort.col === 'num' && sort.dir === 'desc' ? 'asc' : 'desc' })} />
          </div>
        </TableHead>
        {COLUMNS.map(c => {
          const on = sort.col === c.id;
          return (
            <TableHead key={c.id} className={cn(TH, c.right && 'text-right')} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
              <SortButton label={c.label} title={c.title} on={on} dir={sort.dir} right={c.right} onClick={() => onSort({ col: c.id, dir: on ? (sort.dir === 'asc' ? 'desc' : 'asc') : c.first ?? 'asc' })} />
            </TableHead>
          );
        })}
        <TableHead className={cn(TH, 'w-9')} />
      </TableRow>
    </TableHeader>
  );
}

const cell = (v: ReactNode) => v || dash;

export const ProductRow = memo(function ProductRow({ p, selected, selecting, active, h }: ItemProps) {
  const w = p.goldWeights;
  const R = cn(TD, 'num text-right');
  return (
    <TableRow data-pid={p._id} data-state={selected ? 'selected' : undefined} onMouseEnter={() => prefetchProduct(p._id)} onClick={e => h.onActivate(p, e)} onDoubleClick={() => h.onOpen(p)}
      className={cn('group/row cursor-pointer scroll-mt-20 scroll-mb-16 border-0', active && 'bg-muted hover:bg-muted', selected && 'data-[state=selected]:bg-muted/60')}>
      <TableCell className="sticky left-0 z-[1] border-b bg-card p-0">
        <div className={cn('flex h-11 items-center gap-2.5 border-r px-3',
          active ? 'bg-muted shadow-[inset_2px_0_0_var(--foreground)]' : selected ? 'bg-muted/60' : 'group-hover/row:bg-muted/50')}>
          <SelectBox p={p} selected={selected} h={h} className={cn(!selected && !selecting && 'opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100')} />
          <Thumb src={p.cadImageUrl || p.referenceImageUrl} size={128} className="h-8 w-11 rounded-sm border" />
          <Link href={`/products/${p._id}`} onClick={e => e.stopPropagation()} onFocus={() => prefetchProduct(p._id)} title={p.queueCode ? `Open ${p.queueCode}` : 'Open'}
            className="code font-semibold whitespace-nowrap text-foreground underline-offset-2 hover:underline">{p.designNumber}</Link>
        </div>
      </TableCell>
      <TableCell className={cn(TD, 'max-w-[140px] truncate')} title={p.category}>{cell(p.category)}</TableCell>
      <TableCell className={cn(TD, 'max-w-[170px] truncate text-ink-2')} title={p.style}>{cell(p.style)}</TableCell>
      <TableCell className={TD}>{cell(p.lookSize)}</TableCell>
      <TableCell className={cn(TD, 'num max-w-[120px] truncate')} title={p.size ?? undefined}>{cell(p.size)}</TableCell>
      <TableCell className={R}>{cell(grams(w?.nineKt))}</TableCell>
      <TableCell className={R}>{cell(grams(w?.fourteenKt))}</TableCell>
      <TableCell className={R}>{cell(grams(w?.eighteenKt))}</TableCell>
      <TableCell className={R}>{cell(p.totalDiamondPcs)}</TableCell>
      <TableCell className={R}>{cell(p.totalDiamondWeight ? grams(p.totalDiamondWeight) : null)}</TableCell>
      <TableCell className={R}>{cell(p.totalColourstonePcs)}</TableCell>
      <TableCell className={R}>{cell(p.totalColourStoneWeight ? grams(p.totalColourStoneWeight) : null)}</TableCell>
      <TableCell className={TD} onClick={e => e.stopPropagation()}><StatusMenu p={p} /></TableCell>
      <TableCell className={cn(R, 'text-muted-foreground')} title={p.updatedAt}>{timeAgo(p.updatedAt || p.createdAt)}</TableCell>
      <TableCell className={cn(TD, 'px-1.5')} onClick={e => e.stopPropagation()}><QuickMenu p={p} selected={selected} h={h} /></TableCell>
    </TableRow>
  );
});
