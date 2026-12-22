'use client';
import { Fragment, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ClipboardList, Copy, ExternalLink, Flame, MessageCircle, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchOrder, useProducts } from '@/lib/client';
import { activeProducts, isOrderClosed, orderProgress, plural, timeAgo, waLink, type Order } from '@/lib/domain';
import { Button, Card, EmptyState, IconButton, Menu, toast, type MenuItem } from '@/components/kit';
import { Table, TableBody, TableHeader, TableRow } from '@/components/ui/table';
import { ClosedBadge } from '@/components/domain';
import { useOrderActions } from './actions';
import { flattenLines, type Bucket, type Line, type OrderGroup } from './query';
import { DueCell, GroupRow, StageDots, StageStrip, StageStripHead, Td, Th, ThumbStack, UrgentToggle } from './parts';

export const waText = (o: Order) => `Hello ${o.customerName}, this is Prana about your order ${o.orderId}.`;

/** The actions offered for one order (row menu and preview panel share them). */
export function useOrderMenu() {
  const router = useRouter();
  const { deleteOrder, duplicateOrder, setUrgent } = useOrderActions();
  return (o: Order): MenuItem[] => {
    const wa = o.orderType === 'customer' ? waLink(o.phoneNumber, waText(o)) : '';
    return [
      { label: 'Open', icon: <ExternalLink />, onSelect: () => router.push(`/orders/${o._id}`) },
      ...(wa ? [{ label: 'Open on WhatsApp', icon: <MessageCircle />, onSelect: () => { window.open(wa, '_blank', 'noopener,noreferrer'); } }] : []),
      { label: o.isUrgent ? 'Mark not urgent' : 'Mark urgent', icon: <Flame />, onSelect: () => void setUrgent(o, !o.isUrgent) },
      { label: 'Duplicate order', icon: <Copy />, onSelect: async () => {
        const created = await duplicateOrder(o);
        if (created) toast.success(`Duplicated as ${created.orderId}`, { label: 'Open', onClick: () => router.push(`/orders/${created._id}`) });
      } },
      { label: 'Delete', icon: <Trash2 />, danger: true, separatorBefore: true, onSelect: () => void deleteOrder(o) },
    ];
  };
}

export function WhatsApp({ o, className }: { o: Order; className?: string }) {
  const href = o.orderType === 'customer' ? waLink(o.phoneNumber, waText(o)) : '';
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" title="Open on WhatsApp" aria-label={`Open ${o.customerName} on WhatsApp`} onClick={e => e.stopPropagation()}
      className={cn('inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-3 transition-colors hover:bg-ok-soft hover:text-ok', className)}>
      <MessageCircle className="h-3.5 w-3.5" />
    </a>
  );
}

const BUCKET_TONE: Partial<Record<Bucket, string>> = { overdue: 'bg-danger', today: 'bg-warn' };
function GroupLabel({ g }: { g: OrderGroup }) {
  return (
    <span className="flex items-center gap-2 text-xs font-medium text-ink-2">
      {g.bucket && BUCKET_TONE[g.bucket] && <span className={cn('h-1.5 w-1.5 rounded-full', BUCKET_TONE[g.bucket])} />}
      <span className={cn(g.bucket === 'overdue' && 'text-danger', g.bucket === 'today' && 'text-warn')}>{g.label}</span>
      <span className="num font-normal text-ink-3">{g.rows.length}</span>
    </span>
  );
}

interface Props {
  groups: OrderGroup[];
  /** Orders in the system before filtering: decides which empty message to show. */
  total: number;
  onClear: () => void; onNew: () => void;
  selectedId: string | null; onSelect: (id: string) => void;
  /** A preview panel is showing next to the list: a click selects the row instead of opening the order. */
  preview: boolean;
}

/** Orders as a dense table (cards on a phone), grouped under due headers. j / k move the selection, Enter opens it, u flips urgent. */
export function OrdersList({ groups, total, onClear, onNew, selectedId, onSelect, preview }: Props) {
  const router = useRouter();
  const menu = useOrderMenu();
  const { setUrgent } = useOrderActions();
  const { byId, byCode } = useProducts();
  const flat = useMemo(() => groups.flatMap(g => g.rows), [groups]);
  const linesOf = useMemo(() => {
    const map = new Map<string, Line[]>();
    for (const o of flat) map.set(o._id, flattenLines([o], byId, byCode));
    return map;
  }, [flat, byId, byCode]);
  const tableRef = useRef<HTMLTableElement>(null);

  // Keyboard: the newest values are read through a ref so the listener is attached once.
  const live = useRef({ flat, selectedId, onSelect, setUrgent, router });
  useEffect(() => { live.current = { flat, selectedId, onSelect, setUrgent, router }; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || !el || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return;
      if (document.querySelector('[role="dialog"]')) return;
      const { flat: rows, selectedId: sel, onSelect: pick, setUrgent: urgent, router: r } = live.current;
      if (!rows.length) return;
      const i = rows.findIndex(o => o._id === sel);
      const move = (to: number) => {
        e.preventDefault();
        const next = rows[Math.max(0, Math.min(rows.length - 1, to))];
        pick(next._id); prefetchOrder(next._id);
        requestAnimationFrame(() => tableRef.current?.querySelector(`[data-row="${next._id}"]`)?.scrollIntoView({ block: 'nearest' }));
      };
      if (e.key === 'j' || e.key === 'ArrowDown') move(i + 1);
      else if (e.key === 'k' || e.key === 'ArrowUp') move(i < 0 ? 0 : i - 1);
      else if (e.key === 'Enter' && i >= 0 && !/^(BUTTON|A)$/.test(el.tagName)) { e.preventDefault(); r.push(`/orders/${rows[i]._id}`); }
      else if (e.key === 'u' && i >= 0) { e.preventDefault(); void urgent(rows[i], !rows[i].isUrgent); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!flat.length) {
    return (
      <Card pad={false}>
        {total === 0
          ? <EmptyState icon={<ClipboardList />} title="No orders yet" description="Create the first order, then add products to it." action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={onNew}>New order</Button>} />
          : <EmptyState icon={<ClipboardList />} title="No orders match" description="Try a different search or remove a filter." action={<Button onClick={onClear}>Clear filters</Button>} />}
      </Card>
    );
  }

  const open = (o: Order) => router.push(`/orders/${o._id}`);
  const grouped = groups.some(g => g.bucket);
  // With the preview panel next to the list the "Updated" column only fits on very wide screens (the panel shows it too).
  const updatedCol = preview ? 'hidden min-[1680px]:table-cell' : '';

  return (
    <>
      {/* Desktop: dense table */}
      <Card pad={false} className="hidden overflow-hidden lg:block">
          <Table ref={tableRef}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <Th className="w-[1%]">Products</Th><Th>Order</Th><Th>Customer</Th><Th className="w-[1%]"><StageStripHead /></Th>
                <Th className="w-[1%]">Delivery</Th><Th className={cn('w-[1%]', updatedCol)}>Updated</Th><Th className="w-[1%]" aria-label="Actions" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map(g => (
                <Fragment key={g.bucket ?? 'all'}>
                  {grouped && <GroupRow colSpan={7} data-group={g.bucket}><GroupLabel g={g} /></GroupRow>}
                  {g.rows.map(o => {
                    const closed = isOrderClosed(o), lines = linesOf.get(o._id) ?? [], n = activeProducts(o.products).length;
                    const selected = o._id === selectedId;
                    return (
                      <TableRow key={o._id} data-row={o._id} data-order={o.orderId} aria-selected={selected} data-state={selected ? 'selected' : undefined}
                        onClick={() => (preview ? onSelect(o._id) : open(o))} onDoubleClick={() => open(o)} onMouseEnter={() => prefetchOrder(o._id)}
                        className="group cursor-pointer scroll-mt-28">
                        <Td className="relative pr-1">
                          {selected && <span className="absolute inset-y-0 left-0 w-0.5 bg-brand" />}
                          <ThumbStack lines={lines} />
                        </Td>
                        <Td>
                          <span className="flex items-center gap-1 whitespace-nowrap">
                            <Link href={`/orders/${o._id}`} onClick={e => e.stopPropagation()} onFocus={() => prefetchOrder(o._id)} className="code font-semibold text-ink underline-offset-2 hover:underline">{o.orderId}</Link>
                            <UrgentToggle order={o} onToggle={() => void setUrgent(o, !o.isUrgent)} />
                            {closed && <ClosedBadge />}
                          </span>
                          <span className="block whitespace-nowrap text-xs text-ink-3">{o.orderType === 'customer' ? 'Customer' : 'Stock'} · {n ? plural(n, 'product') : 'no products'}</span>
                        </Td>
                        <Td>
                          <span className="block max-w-[190px] truncate font-medium text-ink">{o.customerName}</span>
                          <span className="flex h-4 items-center gap-1 text-xs text-ink-3">
                            {o.phoneNumber ? <span className="num">{o.phoneNumber}</span> : <span>{o.orderType === 'stock' ? 'For stock' : 'No phone'}</span>}
                            <WhatsApp o={o} />
                          </span>
                        </Td>
                        <Td>
                          <span className="flex items-center gap-2">
                            <StageStrip order={o} />
                            <span className="num w-8 text-right text-xs text-ink-3">{n ? `${orderProgress(o)}%` : ''}</span>
                          </span>
                        </Td>
                        <Td><DueCell order={o} /></Td>
                        <Td className={cn('text-xs whitespace-nowrap text-muted-foreground', updatedCol)} title={new Date(o.updatedAt || o.createdAt).toLocaleString('en-IN')}>{timeAgo(o.updatedAt || o.createdAt)}</Td>
                        <Td className="pl-0">
                          <Menu items={menu(o)} trigger={() => <IconButton label={`Actions for ${o.orderId}`}><MoreHorizontal className="h-4 w-4" /></IconButton>} />
                        </Td>
                      </TableRow>
                    );
                  })}
                </Fragment>
              ))}
            </TableBody>
          </Table>
      </Card>

      {/* Phones and tablets: compact rows */}
      <Card pad={false} className="overflow-hidden lg:hidden">
        {groups.map(g => (
          <Fragment key={g.bucket ?? 'all'}>
            {grouped && <div className="flex h-7 items-center border-b bg-muted/50 px-3"><GroupLabel g={g} /></div>}
            <ul>
              {g.rows.map(o => (
                <li key={o._id} data-order={o.orderId} onClick={() => open(o)} onTouchStart={() => prefetchOrder(o._id)}
                  className="flex cursor-pointer items-center gap-3 border-b border-line py-2.5 pl-3 pr-1 transition-colors last:border-b-0 active:bg-sunken">
                  <span className="relative hidden shrink-0 min-[360px]:block">
                    <ThumbStack lines={(linesOf.get(o._id) ?? []).slice(0, 1)} box="h-10 w-10" />
                    {(linesOf.get(o._id)?.length ?? 0) > 1 && <span className="num absolute -bottom-1 -right-1 rounded border border-line bg-surface px-1 text-[10px] font-medium leading-4 text-ink-2">{linesOf.get(o._id)!.length}</span>}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1">
                      <Link href={`/orders/${o._id}`} onClick={e => e.stopPropagation()} className="code text-sm font-semibold text-ink">{o.orderId}</Link>
                      {o.isUrgent && <Flame className="h-3.5 w-3.5 shrink-0 fill-danger/25 text-danger" aria-label="Urgent" />}
                      {isOrderClosed(o) && <ClosedBadge />}
                    </p>
                    <p className="truncate text-sm text-ink-2">{o.customerName}{o.orderType === 'customer' && o.phoneNumber && <span className="num ml-1.5 text-xs text-ink-3">{o.phoneNumber}</span>}</p>
                    <StageDots order={o} className="mt-0.5" />
                  </div>
                  <DueCell order={o} align="right" className="shrink-0" />
                  <span onClick={e => e.stopPropagation()} className="shrink-0">
                    <Menu items={menu(o)} trigger={() => <IconButton label={`Actions for ${o.orderId}`}><MoreHorizontal className="h-4 w-4" /></IconButton>} />
                  </span>
                </li>
              ))}
            </ul>
          </Fragment>
        ))}
      </Card>
    </>
  );
}
