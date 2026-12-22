'use client';
import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ClipboardList, Factory, History as HistoryIcon, Link2, Plus, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, keys, mutate, prefetchOrder, prefetchProduct, useProducts } from '@/lib/client';
import { fmtCt, fmtDate, fmtDateTime, goldColoursOf, isOrderClosed, plural, timeAgo, type ChangelogEntry, type GoldWeights, type Order, type OrderProduct, type Product, type ProductLite, type StoneLine } from '@/lib/domain';
import { Badge, Button, EmptyState, IconButton, Modal, Skeleton, toast } from '@/components/ui';
import { ClosedBadge, DueLabel, OrderTypeBadge, ProductPicker, StageBadge, StatusBadge, Thumb } from '@/components/domain';
import { GOLD_KEYS, goldText, lineTotals, type ProductEditor, type Slot } from './editor';

// ── Versions side by side ─────────────────────────────────────────────────────

export function VersionsTable({ slots, active, onSelect, onDelete, onAdd }: { slots: Slot[]; active: number; onSelect: (n: number) => void; onDelete: (n: number) => void; onAdd: () => void }) {
  const base = slots[0];
  const cells = (s: Slot) => {
    const t = lineTotals(s.stoneLines);
    return {
      size: s.size || '—',
      ...Object.fromEntries(GOLD_KEYS.map(([k]) => [k, s.goldWeights?.[k] != null ? `${+(s.goldWeights[k] as number).toFixed(3)} g` : '—'])),
      diamonds: t.dP || t.dW ? `${fmtCt(t.dW)} · ${t.dP} pcs` : '—',
      colour: t.cP || t.cW ? `${fmtCt(t.cW)} · ${t.cP} pcs` : '—',
      lines: String(s.stoneLines.length),
      rhodium: s.rhodiumInstruction || '—',
    } as Record<string, string>;
  };
  const baseCells = cells(base);
  const cols: [string, string, boolean][] = [['size', 'Size', false], ['nineKt', 'Gold 9kt', true], ['fourteenKt', 'Gold 14kt', true], ['eighteenKt', 'Gold 18kt', true], ['diamonds', 'Diamonds', true], ['colour', 'Colour stones', true], ['lines', 'Lines', true], ['rhodium', 'Rhodium', false]];
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="table min-w-[860px]">
          <thead><tr><th>Version</th>{cols.map(([k, label, r]) => <th key={k} className={r ? 'r' : undefined}>{label}</th>)}<th>Added</th><th className="w-10" /></tr></thead>
          <tbody>
            {slots.map(s => {
              const c = cells(s);
              return (
                <tr key={s.number} onClick={() => onSelect(s.number)} className="cursor-pointer">
                  <td>
                    <span className="flex items-center gap-2">
                      <span className={cn('font-semibold', s.number === active ? 'text-brand' : 'text-ink')}>{s.label}</span>
                      {s.number === 1 ? <Badge>Base</Badge> : s.name ? <span className="text-xs text-ink-3">V{s.number}</span> : null}
                      {s.number === active && <Badge tone="brand">Open</Badge>}
                    </span>
                  </td>
                  {cols.map(([k, , r]) => (
                    <td key={k} className={cn(r && 'r', k === 'size' || k === 'rhodium' ? 'max-w-[180px] truncate' : 'whitespace-nowrap', s.number !== 1 && c[k] !== baseCells[k] ? 'font-semibold text-brand' : c[k] === '—' && 'text-ink-3')} title={k === 'size' || k === 'rhodium' ? c[k] : undefined}>{c[k]}</td>
                  ))}
                  <td className="whitespace-nowrap text-ink-3">{s.number === 1 ? '—' : fmtDate(s.createdAt)}</td>
                  <td onClick={e => e.stopPropagation()}>
                    {s.number !== 1 && <IconButton label={`Delete ${s.label}`} variant="danger-ghost" onClick={() => onDelete(s.number)}><Trash2 className="h-3.5 w-3.5" /></IconButton>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
        <p className="text-xs text-ink-3">{slots.length > 1 ? 'Values that differ from V1 are highlighted. Click a row to open that version.' : 'Only the base product so far. Add a version for another size or stone layout of the same design.'}</p>
        <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={onAdd}>Add version</Button>
      </div>
    </div>
  );
}

// ── Linked products ───────────────────────────────────────────────────────────

export function LinkedProducts({ product, editor }: { product: Product; editor: ProductEditor }) {
  const { byId, isLoading } = useProducts();
  const [picking, setPicking] = useState(false);
  const ids = useMemo(() => (product.linkedProducts ?? []).map(String), [product.linkedProducts]);
  const exclude = useMemo(() => [product._id, ...ids], [product._id, ids]);

  const change = (target: ProductLite, method: 'POST' | 'DELETE') => editor.run(
    () => api<Product>(`${keys.product(product._id)}/links`, { method, body: { targetId: target._id } }),
    p => ({ ...p, linkedProducts: method === 'POST' ? [...ids, target._id] : ids.filter(x => x !== target._id) }),
  ).then(() => { void mutate(keys.product(target._id)); });   // the link is stored on both products

  const link = (target: ProductLite) => { setPicking(false); change(target, 'POST').then(() => toast.success(`Linked with ${target.designNumber}`), () => {}); };
  const unlink = (target: ProductLite) => {
    change(target, 'DELETE').then(() => toast.success(`Unlinked ${target.designNumber}`, { label: 'Undo', onClick: () => { change(target, 'POST').catch(() => {}); } }), () => {});
  };

  return (
    <div className="p-4">
      {ids.length === 0 ? (
        <EmptyState className="py-8" icon={<Link2 />} title="No linked products" description="Link matching pieces, such as the earrings that go with a pendant. The link shows on both products."
          action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setPicking(true)}>Link a product</Button>} />
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {ids.map(lid => {
            const p = byId.get(lid);
            if (!p) return isLoading ? <Skeleton key={lid} className="h-[68px] rounded-lg" /> : <div key={lid} className="flex h-[68px] items-center rounded-lg border border-dashed border-line px-3 text-sm text-ink-3">This product no longer exists.</div>;
            return (
              <div key={lid} className="group relative flex items-center rounded-lg border border-line transition-colors hover:border-line-strong hover:bg-sunken/50">
                <Link href={`/products/${lid}`} onMouseEnter={() => prefetchProduct(lid)} onFocus={() => prefetchProduct(lid)} className="flex min-w-0 flex-1 items-center gap-3 p-2">
                  <Thumb src={p.cadImageUrl || p.referenceImageUrl} size={120} className="h-[52px] w-[52px] rounded-md border border-line" />
                  <span className="min-w-0 flex-1">
                    <span className="code block truncate text-base font-semibold text-ink">{p.designNumber}</span>
                    <span className="block truncate text-xs text-ink-3">{[p.category, p.style].filter(Boolean).join(' · ') || 'No details yet'}</span>
                  </span>
                  <StatusBadge status={p.status} />
                </Link>
                <IconButton label={`Unlink ${p.designNumber}`} className="mr-1.5" onClick={() => unlink(p)}><X className="h-3.5 w-3.5" /></IconButton>
              </div>
            );
          })}
          <button type="button" onClick={() => setPicking(true)} className="flex min-h-[68px] items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong text-sm font-medium text-ink-2 transition-colors hover:border-brand hover:text-brand">
            <Plus className="h-4 w-4" />Link a product
          </button>
        </div>
      )}
      <Modal open={picking} onClose={() => setPicking(false)} title={`Link a product with ${product.designNumber}`} width="lg">
        <ProductPicker onPick={link} exclude={exclude} placeholder="Search the catalogue by design number, category or style…" />
      </Modal>
    </div>
  );
}

// ── Used in orders ────────────────────────────────────────────────────────────

/** Order lines that are this product: matched by the stored product reference, or by design number on lines without one. */
export function ordersUsing(orders: Order[] | undefined, product: { _id: string; designNumber: string }) {
  const rows: { order: Order; line: OrderProduct; key: string }[] = [];
  for (const o of orders ?? []) {
    o.products.forEach((p, i) => {
      if (p.isVendorProduct) return;
      if (p.productRef ? String(p.productRef) === product._id : p.productCode === product.designNumber) rows.push({ order: o, line: p, key: `${o._id}-${i}` });
    });
  }
  return rows.sort((a, b) => b.order.createdAt.localeCompare(a.order.createdAt));
}

export function UsedInOrders({ rows, loading }: { rows: ReturnType<typeof ordersUsing>; loading: boolean }) {
  if (loading) return <div className="space-y-2 p-4">{[0, 1, 2].map(i => <Skeleton key={i} className="h-10" />)}</div>;
  if (!rows.length) return <EmptyState className="py-10" icon={<ClipboardList />} title="Not ordered yet" description="Orders that include this design will be listed here with their stage and quantity." />;
  const live = rows.filter(r => !r.line.isCancelled);
  const open = live.filter(r => !isOrderClosed(r.order));
  return (
    <div>
      <p className="px-4 py-2.5 text-sm text-ink-2">
        <b className="num font-semibold text-ink">{live.reduce((n, r) => n + (r.line.quantity || 0), 0)}</b> {live.reduce((n, r) => n + (r.line.quantity || 0), 0) === 1 ? 'piece' : 'pieces'} across {plural(new Set(live.map(r => r.order._id)).size, 'order')}
        {open.length > 0 && <> · <span className="text-ink">{plural(open.length, 'line')} still in production</span></>}
      </p>
      <div className="divide-y divide-line border-t border-line">
        {rows.map(({ order: o, line: p, key }) => (
          <Link key={key} href={`/orders/${o._id}`} onMouseEnter={() => prefetchOrder(o._id)} onFocus={() => prefetchOrder(o._id)}
            className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 transition-colors hover:bg-sunken/60', p.isCancelled && 'opacity-60')}>
            <span className="code w-20 shrink-0 font-semibold text-ink">{o.orderId}</span>
            <span className="min-w-0 flex-1 basis-32 truncate text-base text-ink">{o.customerName}</span>
            <OrderTypeBadge type={o.orderType} />
            <span className="num w-14 shrink-0 text-right text-sm text-ink">× {p.quantity}</span>
            <span className="hidden w-36 shrink-0 truncate text-sm text-ink-2 md:block">{[p.goldCarat, goldColoursOf(p).join(' / ')].filter(Boolean).join(' · ') || '—'}</span>
            <span className="flex w-32 shrink-0 justify-start">{p.isCancelled ? <Badge tone="danger">Cancelled</Badge> : <StageBadge stage={p.stage} />}</span>
            <span className="hidden w-44 shrink-0 justify-end lg:flex">{isOrderClosed(o) ? <ClosedBadge /> : <DueLabel order={o} />}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

// ── Manufacturing runs ────────────────────────────────────────────────────────

export function ManufacturingRuns({ product }: { product: Product }) {
  const runs = [...(product.manufacturingRuns ?? [])].sort((a, b) => b.runNumber - a.runNumber);
  if (!runs.length) return <EmptyState className="py-10" icon={<Factory />} title="No manufacturing runs yet" description="A run is logged each time this design goes into manufacturing on an order." />;
  return (
    <div className="overflow-x-auto">
      <table className="table min-w-[520px]">
        <thead><tr><th>Run</th><th>Order</th><th>Product code</th><th>Date</th></tr></thead>
        <tbody>
          {runs.map(r => (
            <tr key={r._id ?? r.runNumber}>
              <td className="code font-semibold">{product.designNumber}-{String(r.runNumber).padStart(3, '0')}</td>
              <td>{r.orderId && r.orderMongoId
                ? <Link href={`/orders/${r.orderMongoId}`} onMouseEnter={() => prefetchOrder(String(r.orderMongoId))} className="code font-medium text-brand hover:underline">{r.orderId}</Link>
                : <span className="code">{r.orderId || '—'}</span>}</td>
              <td className="code">{r.productCode || '—'}</td>
              <td className="whitespace-nowrap text-ink-2">{fmtDate(r.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── History ───────────────────────────────────────────────────────────────────

const FIELD_LABEL: Record<string, string> = {
  designNumber: 'Design number', category: 'Category', categoryCode: 'Category code', style: 'Style', styleCode: 'Style code', queueCode: 'Queue code',
  size: 'Size', cadImageUrl: 'CAD image', referenceImageUrl: 'Reference image', goldWeights: 'Gold weights', rhodiumInstruction: 'Rhodium instruction', status: 'Status',
  remarks: 'Remarks', additionalImages: 'More images', lookSize: 'Look size', name: 'Version name', styles: 'Styles', distinctiveness: 'Distinctiveness',
  totalDiamondWeight: 'Total diamond weight', totalDiamondPcs: 'Total diamond pieces', totalColourStoneWeight: 'Total colour-stone weight', totalColourstonePcs: 'Total colour-stone pieces',
};
const human = (s: string) => FIELD_LABEL[s] ?? s.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()).toLowerCase().replace(/^./, c => c.toUpperCase());
const blank = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && Object.values(v as object).every(x => x == null));
const V = ({ children }: { children: ReactNode }) => <span className="font-medium text-ink">{children}</span>;
const show = (v: unknown): string => {
  if (typeof v === 'number') return String(+v.toFixed(6));
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return v.map(show).join(', ');
  if (typeof v === 'object' && v) return Object.entries(v).filter(([, x]) => x != null).map(([k, x]) => `${human(k).toLowerCase()} ${show(x)}`).join(', ');
  const s = String(v); return s.length > 90 ? `${s.slice(0, 90)}…` : s;
};

/** One changelog entry as a plain sentence. */
function sentence(e: ChangelogEntry): { where?: string; text: ReactNode } {
  const m = e.field.match(/^v(\d+)\.(.+)$/);
  const where = m ? `V${m[1]}` : undefined;
  const field = m ? m[2] : e.field;
  const { oldValue: a, newValue: b } = e;

  if (field === 'stoneLines') {
    const x = Array.isArray(a) ? (a as StoneLine[]) : [], y = Array.isArray(b) ? (b as StoneLine[]) : [];
    const tx = lineTotals(x), ty = lineTotals(y);
    const bits: string[] = [];
    if (x.length === 0) return { where, text: <>Stone lines added: <V>{[plural(y.length, 'line'), ty.dP ? `${fmtCt(ty.dW)} in ${ty.dP} diamond pcs` : '', ty.cP ? `${ty.cP} colour-stone pcs` : ''].filter(Boolean).join(', ')}</V></> };
    if (x.length !== y.length) bits.push(`${plural(x.length, 'line')} to ${y.length}`);
    if (tx.dW !== ty.dW) bits.push(`diamonds ${fmtCt(tx.dW)} to ${fmtCt(ty.dW)}`);
    if (tx.dP !== ty.dP) bits.push(`${tx.dP} to ${ty.dP} diamond pcs`);
    if (tx.cW !== ty.cW || tx.cP !== ty.cP) bits.push(`colour stones ${fmtCt(tx.cW)} / ${tx.cP} pcs to ${fmtCt(ty.cW)} / ${ty.cP} pcs`);
    return { where, text: <>Stone lines {x.length === 0 ? 'added' : y.length === 0 ? 'removed' : 'changed'}{bits.length > 0 ? <>: <V>{bits.join(', ')}</V></> : x.length && y.length ? ' (shape, size or notes edited)' : ''}</> };
  }
  if (field === 'versions') return { where, text: typeof b === 'string' ? b : 'Versions changed' };
  if (field === 'goldWeights') {
    const x = goldText(a as GoldWeights), y = goldText(b as GoldWeights);
    return { where, text: !x ? <>Gold weights set to <V>{y || '—'}</V></> : !y ? <>Gold weights cleared (were <V>{x}</V>)</> : <>Gold weights changed from <V>{x}</V> to <V>{y}</V></> };
  }
  if (field === 'additionalImages') {
    const x = Array.isArray(a) ? a.length : 0, y = Array.isArray(b) ? b.length : 0;
    return { where, text: y > x ? `${plural(y - x, 'image')} added` : y < x ? `${plural(x - y, 'image')} removed` : 'Images changed' };
  }
  if (field === 'cadImageUrl' || field === 'referenceImageUrl') {
    const label = human(field);
    return { where, text: blank(a) ? `${label} added` : blank(b) ? `${label} removed` : `${label} replaced` };
  }
  const label = human(field);
  if (blank(a)) return { where, text: <>{label} set to <V>{show(b)}</V></> };
  if (blank(b)) return { where, text: <>{label} cleared (was <V>{show(a)}</V>)</> };
  return { where, text: <>{label} changed from <V>{show(a)}</V> to <V>{show(b)}</V></> };
}

export function History({ product }: { product: Product }) {
  const [all, setAll] = useState(false);
  const entries = useMemo(() => [...(product.changelog ?? [])].reverse(), [product.changelog]);
  const shown = all ? entries : entries.slice(0, 20);
  return (
    <div className="px-4 py-3">
      {entries.length === 0 && <p className="mb-3 flex items-center gap-2 text-sm text-ink-3"><HistoryIcon className="h-4 w-4" />No changes recorded since this product was added.</p>}
      <ol className="relative ml-1.5 border-l border-line">
        {shown.map((e, i) => {
          const s = sentence(e);
          return (
            <li key={`${e.changedAt}-${e.field}-${i}`} className="relative py-1.5 pl-5">
              <span className="absolute -left-[4.5px] top-[13px] h-2 w-2 rounded-full border border-line-strong bg-surface" />
              <p className="text-sm leading-relaxed text-ink-2">
                {s.where && <Badge className="mr-1.5 align-middle">{s.where}</Badge>}
                {s.text}
                <span className="num whitespace-nowrap text-ink-3" title={fmtDateTime(e.changedAt)}> · {timeAgo(e.changedAt)}</span>
              </p>
            </li>
          );
        })}
        {(all || entries.length <= 20) && (
          <li className="relative py-1.5 pl-5">
            <span className="absolute -left-[4.5px] top-[13px] h-2 w-2 rounded-full bg-brand" />
            <p className="text-sm text-ink-2">Product added<span className="num text-ink-3" title={fmtDateTime(product.createdAt)}> · {fmtDate(product.createdAt)}</span></p>
          </li>
        )}
      </ol>
      {!all && entries.length > 20 && <Button size="sm" variant="ghost" className="mt-1" onClick={() => setAll(true)}>Show all {entries.length} changes</Button>}
    </div>
  );
}
