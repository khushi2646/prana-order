'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Shapes } from 'lucide-react';
import { prefetchOrder } from '@/lib/client';
import { Badge, Button, EmptyState } from '@/components/ui';
import { ClosedBadge, DueLabel, Thumb, UrgentBadge } from '@/components/domain';
import { isOrderClosed } from '@/lib/domain';
import { useOrderActions } from './actions';
import { lineTitle, type Line } from './query';
import { StageMenu, goldText } from './parts';

function Title({ l }: { l: Line }) {
  const sub = l.p.isVendorProduct ? l.p.vendorDescription : [l.lite?.category, l.lite?.style].filter(Boolean).join(' · ');
  return (
    <span className="min-w-0">
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="code font-semibold text-ink">{lineTitle(l.p)}</span>
        {l.p.isVendorProduct && <Badge tone="violet">Vendor</Badge>}
        {l.p.isNewProduct && !l.p.productRef && <Badge tone="warn">Details incomplete</Badge>}
      </span>
      {sub && <span className="block max-w-[260px] truncate text-xs text-ink-3">{sub}</span>}
    </span>
  );
}

/** Every order line as its own row: what is being made, for whom, and where it is in production. */
export function LinesView({ lines, total, onClear }: { lines: Line[]; total: number; onClear: () => void }) {
  const router = useRouter();
  const { moveLine } = useOrderActions();
  const open = (l: Line) => router.push(`/orders/${l.order._id}`);

  if (!lines.length) {
    return (
      <div className="card">
        {total === 0
          ? <EmptyState icon={<Shapes />} title="No products on order" description="Products appear here once they are added to an order." />
          : <EmptyState icon={<Shapes />} title="No products match" description="Try a different search or remove a filter." action={<Button onClick={onClear}>Clear filters</Button>} />}
      </div>
    );
  }

  return (
    <>
      <div className="card hidden overflow-x-auto lg:block">
        <table className="table">
          <thead>
            <tr><th className="w-[1%]" aria-label="Image" /><th>Product</th><th>Order</th><th className="r w-[1%]">Qty</th><th>Gold</th><th className="w-[1%]">Stage</th><th>Delivery</th></tr>
          </thead>
          <tbody>
            {lines.map(l => (
              <tr key={l.key} onClick={() => open(l)} onMouseEnter={() => prefetchOrder(l.order._id)} className="cursor-pointer">
                <td className="!py-1.5 !pr-0"><Thumb src={l.image} size={64} className="h-10 w-10 rounded-md border border-line" /></td>
                <td><Title l={l} /></td>
                <td>
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <Link href={`/orders/${l.order._id}`} onClick={e => e.stopPropagation()} className="code font-semibold text-ink hover:text-brand hover:underline">{l.order.orderId}</Link>
                    <span className="max-w-[180px] truncate text-ink-2">{l.order.customerName}</span>
                    {l.order.isUrgent && <UrgentBadge />}
                    {isOrderClosed(l.order) && <ClosedBadge />}
                  </span>
                </td>
                <td className="r">{l.p.quantity}</td>
                <td className="whitespace-nowrap text-ink-2">{goldText(l.p) || <span className="text-ink-3">—</span>}</td>
                <td><StageMenu stage={l.p.stage} onChange={s => void moveLine(l.order, l.index, s)} /></td>
                <td><DueLabel order={l.order} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="grid gap-2.5 sm:grid-cols-2 lg:hidden">
        {lines.map(l => (
          <li key={l.key} onClick={() => open(l)} onTouchStart={() => prefetchOrder(l.order._id)} className="card flex cursor-pointer gap-3 p-3 transition-shadow hover:shadow-lift">
            <Thumb src={l.image} size={128} className="h-14 w-14 rounded-md border border-line" />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <Title l={l} />
                <span className="num shrink-0 text-sm text-ink-2">× {l.p.quantity}</span>
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="code font-semibold text-ink">{l.order.orderId}</span>
                <span className="truncate text-ink-2">{l.order.customerName}</span>
                {l.order.isUrgent && <UrgentBadge />}
                {isOrderClosed(l.order) && <ClosedBadge />}
              </p>
              {goldText(l.p) && <p className="mt-0.5 text-xs text-ink-3">{goldText(l.p)}</p>}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <StageMenu stage={l.p.stage} onChange={s => void moveLine(l.order, l.index, s)} />
                <DueLabel order={l.order} className="text-xs" />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
