'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ClipboardList, Copy, ExternalLink, Flame, MessageCircle, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchOrder } from '@/lib/client';
import { activeProducts, isOrderClosed, orderProgress, plural, timeAgo, waLink, type Order } from '@/lib/domain';
import { Button, EmptyState, IconButton, Menu, Progress, toast, toneDot, type MenuItem } from '@/components/ui';
import { ClosedBadge, DueLabel, OrderTypeBadge, UrgentBadge } from '@/components/domain';
import { useOrderActions } from './actions';
import { stageCounts } from './query';

const waText = (o: Order) => `Hello ${o.customerName}, this is Prana about your order ${o.orderId}.`;

function useRowMenu() {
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

/** Product count, a dot + count per stage that has products, and how far the order is through production. */
function Pipeline({ o, className }: { o: Order; className?: string }) {
  const live = activeProducts(o.products);
  if (!live.length) return <span className={cn('text-sm text-ink-3', className)}>No products yet</span>;
  const pct = orderProgress(o);
  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex items-center gap-2.5">
        <span className="num shrink-0 font-medium text-ink">{plural(live.length, 'product')}</span>
        <span className="flex min-w-0 items-center gap-2 text-xs text-ink-2">
          {stageCounts(o.products).filter(s => s.count > 0).map(s => (
            <span key={s.value} title={`${s.label}: ${s.count}`} className="inline-flex items-center gap-1 whitespace-nowrap">
              <span className={cn('h-1.5 w-1.5 rounded-full', toneDot(s.tone))} />{s.short}{live.length > 1 && <span className="num text-ink-3">{s.count}</span>}
            </span>
          ))}
        </span>
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        <Progress value={pct} tone={pct === 100 ? 'ok' : 'brand'} className="max-w-[180px]" />
        <span className="num w-8 shrink-0 text-2xs text-ink-3">{pct}%</span>
      </div>
    </div>
  );
}

function WhatsApp({ o }: { o: Order }) {
  const href = o.orderType === 'customer' ? waLink(o.phoneNumber, waText(o)) : '';
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" title="Open on WhatsApp" aria-label={`Open ${o.customerName} on WhatsApp`} onClick={e => e.stopPropagation()}
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-ok-soft hover:text-ok">
      <MessageCircle className="h-3.5 w-3.5" />
    </a>
  );
}

export function OrdersList({ rows, total, onClear, onNew }: { rows: Order[]; total: number; onClear: () => void; onNew: () => void }) {
  const router = useRouter();
  const menu = useRowMenu();
  const open = (o: Order) => router.push(`/orders/${o._id}`);

  if (!rows.length) {
    return (
      <div className="card">
        {total === 0
          ? <EmptyState icon={<ClipboardList />} title="No orders yet" description="Create the first order, then add products to it." action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={onNew}>New order</Button>} />
          : <EmptyState icon={<ClipboardList />} title="No orders match" description="Try a different search or remove a filter." action={<Button onClick={onClear}>Clear filters</Button>} />}
      </div>
    );
  }

  return (
    <>
      {/* Desktop: dense table */}
      <div className="card hidden overflow-x-auto lg:block">
        <table className="table">
          <thead>
            <tr>
              <th className="w-[1%]">Order</th><th>Customer</th><th className="w-[1%]">Type</th><th>Products</th><th>Delivery</th><th className="w-[1%]">Updated</th><th className="w-[1%]" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map(o => {
              const closed = isOrderClosed(o);
              return (
                <tr key={o._id} onClick={() => open(o)} onMouseEnter={() => prefetchOrder(o._id)} className="cursor-pointer">
                  <td>
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <Link href={`/orders/${o._id}`} onClick={e => e.stopPropagation()} onFocus={() => prefetchOrder(o._id)} className="code font-semibold text-ink hover:text-brand hover:underline">{o.orderId}</Link>
                      {o.isUrgent && <UrgentBadge />}
                      {closed && <ClosedBadge />}
                    </span>
                  </td>
                  <td>
                    <span className="flex items-center gap-1.5">
                      <span className="min-w-0">
                        <span className="block max-w-[220px] truncate font-medium text-ink">{o.customerName}</span>
                        {o.phoneNumber && <span className="num block text-xs text-ink-3">{o.phoneNumber}</span>}
                      </span>
                      <WhatsApp o={o} />
                    </span>
                  </td>
                  <td><OrderTypeBadge type={o.orderType} /></td>
                  <td><Pipeline o={o} /></td>
                  <td><DueLabel order={o} /></td>
                  <td className="whitespace-nowrap text-xs text-ink-3" title={new Date(o.updatedAt || o.createdAt).toLocaleString('en-IN')}>{timeAgo(o.updatedAt || o.createdAt)}</td>
                  <td>
                    <Menu items={menu(o)} trigger={toggle => <IconButton label={`Actions for ${o.orderId}`} onClick={toggle}><MoreHorizontal className="h-4 w-4" /></IconButton>} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Phones and tablets: cards */}
      <ul className="grid gap-2.5 sm:grid-cols-2 lg:hidden">
        {rows.map(o => (
          <li key={o._id} onClick={() => open(o)} onTouchStart={() => prefetchOrder(o._id)} onMouseEnter={() => prefetchOrder(o._id)}
            className="card cursor-pointer p-3 transition-shadow hover:shadow-lift">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Link href={`/orders/${o._id}`} onClick={e => e.stopPropagation()} className="code font-semibold text-ink">{o.orderId}</Link>
                  <OrderTypeBadge type={o.orderType} />
                  {o.isUrgent && <UrgentBadge />}
                  {isOrderClosed(o) && <ClosedBadge />}
                </p>
                <p className="mt-1 truncate text-base font-medium text-ink">{o.customerName}{o.phoneNumber && <span className="num ml-2 text-xs font-normal text-ink-3">{o.phoneNumber}</span>}</p>
              </div>
              <span className="-mr-1 -mt-1 flex shrink-0 items-center" onClick={e => e.stopPropagation()}>
                <WhatsApp o={o} />
                <Menu items={menu(o)} trigger={toggle => <IconButton label={`Actions for ${o.orderId}`} onClick={toggle}><MoreHorizontal className="h-4 w-4" /></IconButton>} />
              </span>
            </div>
            <Pipeline o={o} className="mt-2.5" />
            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2">
              <DueLabel order={o} />
              <span className="text-xs text-ink-3">{timeAgo(o.updatedAt || o.createdAt)}</span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
