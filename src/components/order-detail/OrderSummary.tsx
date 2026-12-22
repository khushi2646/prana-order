'use client';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { CheckCircle2, ChevronsRight, Flame, MessageCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { STAGES, daysFromToday, fmtCt, fmtDate, fmtDateShort, fmtG, fmtNum, isOrderClosed, orderProgress, plural, waLink, type Order } from '@/lib/domain';
import { Button, Card, Tip, toneDot } from '@/components/kit';
import { OrderTypeBadge, Thumb, dueText } from '@/components/domain';
import { patchOrder } from './actions';
import type { orderTotals } from './lib';

const PHONE_LABEL = ['CAD', 'Proc', 'Assort', 'Mfg', 'Recd'];

function Cell({ label, value, sub, tone, href, onClick }: { label: string; value: ReactNode; sub: ReactNode; tone?: 'danger' | 'warn' | 'ok'; href?: string; onClick?: () => void }) {
  const cls = 'block min-w-0 -mb-px -mr-px border-b border-r border-line px-4 py-3 text-left';
  const body = <>
    <span className="block text-xs font-medium text-ink-3">{label}</span>
    <span className={cn('num block truncate text-xl font-semibold leading-8 tracking-tight', tone === 'danger' ? 'text-danger' : tone === 'warn' ? 'text-warn' : tone === 'ok' ? 'text-ok' : 'text-ink')}>{value}</span>
    <span className={cn('num block truncate text-xs', tone === 'danger' ? 'font-medium text-danger' : tone === 'warn' ? 'font-medium text-warn' : 'text-ink-3')}>{sub}</span>
  </>;
  if (href) return <Link href={href} className={cn(cls, 'transition-colors hover:bg-sunken/60')}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cn(cls, 'transition-colors hover:bg-sunken/60')}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

interface Props {
  order: Order;
  totals: ReturnType<typeof orderTotals>;
  short: { pcs: number; sizes: number };
  /** Picture of each product line, by position. */
  images: (string | null | undefined)[];
  titles: string[];
  stockHref: string;
  advancing?: boolean;
  onAdvanceAll: () => void;
  onEditDetails: () => void;
}

/** Where the order stands, at a glance: who, when, how far along, and what it adds up to. */
export function OrderSummary({ order, totals, short, images, titles, stockHref, advancing, onAdvanceAll, onEditDetails }: Props) {
  const closed = isOrderClosed(order);
  const pct = orderProgress(order);
  const due = closed ? null : dueText(order.deliveryDate);
  const wa = waLink(order.phoneNumber);
  const live = order.products.map((p, i) => ({ p, i })).filter(x => !x.p.isCancelled);
  const received = live.filter(x => x.p.stage === 'order_received').length;
  const movable = live.length - received;
  const days = daysFromToday(order.deliveryDate);
  const goTo = (i: number) => document.getElementById(`line-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <Card pad={false} className="overflow-hidden">
      {closed && (
        <p className="flex items-start gap-2 border-b border-line px-4 py-2 text-sm text-ink-2">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
          <span><b className="font-semibold text-ink">Closed{order.closedAt ? ` on ${fmtDate(order.closedAt)}` : ''}.</b> Every product is received. Moving one back, or adding a product, reopens the order.</span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <h2 className="min-w-0 truncate text-lg font-semibold leading-7 tracking-tight text-ink">{order.customerName}</h2>
        <OrderTypeBadge type={order.orderType} />
        <Tip label={order.isUrgent ? 'Click to remove urgent' : 'Mark this order urgent'}>
          <Button size="xs" variant="ghost" aria-pressed={order.isUrgent} icon={<Flame />} onClick={() => { void patchOrder(order, { isUrgent: !order.isUrgent }); }}
            className={cn('h-5 rounded-full px-2 text-2xs', order.isUrgent ? 'bg-danger-soft text-danger hover:bg-danger-soft hover:text-danger' : 'text-ink-3')}>
            {order.isUrgent ? 'Urgent' : 'Mark urgent'}
          </Button>
        </Tip>
        <span className="ml-auto flex items-center gap-2 text-sm text-ink-2">
          {order.phoneNumber && (wa
            ? <a href={wa} target="_blank" rel="noreferrer" title="Chat on WhatsApp" className="num flex items-center gap-1.5 hover:text-ink"><MessageCircle className="h-3.5 w-3.5 text-ok" />{order.phoneNumber}</a>
            : <span className="num">{order.phoneNumber}</span>)}
          {movable > 0 && live.length > 1 && <Button size="sm" loading={advancing} icon={<ChevronsRight className="h-3.5 w-3.5" />} onClick={onAdvanceAll} className="ml-1">Move all to next stage</Button>}
        </span>
      </div>

      <div className="grid grid-cols-2 border-t border-line sm:grid-cols-3 xl:grid-cols-6">
        <Cell label="Delivery" onClick={onEditDetails}
          value={order.deliveryDate ? fmtDateShort(order.deliveryDate) : 'Not set'}
          sub={!order.deliveryDate ? 'Add a delivery date' : closed ? 'Order closed' : due?.text ?? ''}
          tone={due?.late ? 'danger' : due?.today ? 'warn' : !closed && days != null && days <= 2 ? 'warn' : undefined} />
        <Cell label="Progress" value={`${pct}%`} tone={closed ? 'ok' : undefined}
          sub={live.length ? `${received} of ${live.length} received` : 'No products yet'} />
        <Cell label="Products" value={fmtNum(totals.products)}
          sub={`${plural(totals.pieces, 'piece')}${totals.cancelled ? ` · ${totals.cancelled} cancelled` : ''}`} />
        <Cell label="Stones" value={totals.stonePcs ? fmtNum(totals.stonePcs) : '—'}
          sub={totals.stonePcs ? `pcs${totals.stoneCt != null ? ` · ≈ ${fmtCt(totals.stoneCt, 2)}` : ''}` : 'No stone lines'} />
        <Cell label="Gold" value={totals.gold != null ? fmtG(totals.gold) : '—'}
          sub={totals.gold == null ? 'No weight in the catalogue' : totals.goldKnown < totals.products ? `for ${totals.goldKnown} of ${plural(totals.products, 'product')}` : 'from the catalogue'} />
        <Cell label="Stock cover" href={stockHref}
          value={!totals.stonePcs ? '—' : closed ? 'Done' : short.pcs ? `${fmtNum(short.pcs)} short` : 'In stock'}
          tone={!totals.stonePcs || closed ? undefined : short.pcs ? 'danger' : 'ok'}
          sub={!totals.stonePcs ? 'Nothing to check' : closed ? 'Open stock check' : short.pcs ? `across ${plural(short.sizes, 'size')}` : 'Every stone is covered'} />
      </div>

      {/* Stage track: which products sit where */}
      <div className="grid grid-cols-5 divide-x divide-line">
        {STAGES.map((s, si) => {
          const here = live.filter(x => (x.p.stage ?? 'cad') === s.value);
          return (
            <div key={s.value} className="min-w-0 px-2 pb-2.5 pt-2 sm:px-3">
              <span className={cn('block h-1 rounded-full', here.length ? toneDot(s.tone) : 'bg-line')} />
              <p className={cn('mt-2 flex items-center gap-1 text-xs font-medium', here.length ? 'text-ink' : 'text-ink-3')}>
                <span className="truncate sm:hidden">{PHONE_LABEL[si]}</span><span className="hidden truncate sm:inline">{s.short}</span>
                <span className={cn('num ml-auto', here.length ? 'font-semibold' : 'font-normal')}>{here.length}</span>
              </p>
              <div className={cn('mt-1.5 flex flex-wrap gap-1', live.length > 0 && 'min-h-8')}>
                {here.slice(0, 5).map(({ p, i }) => (
                  <Tip key={i} label={`${titles[i]}${p.quantity > 1 ? ` × ${p.quantity}` : ''}`}>
                    <button type="button" onClick={() => goTo(i)} aria-label={`Go to ${titles[i]}`} className={cn('group flex min-w-0 items-center gap-2 rounded text-left', here.length <= 2 && 'sm:w-full')}>
                      <Thumb src={images[i]} size={64} className="h-7 w-7 rounded border border-line transition-colors group-hover:border-ink-3 sm:h-8 sm:w-8" />
                      {here.length <= 2 && <span className="hidden min-w-0 flex-1 truncate text-xs text-ink-2 group-hover:text-ink sm:block"><span className={cn(!p.isVendorProduct && 'code')}>{titles[i]}</span>{p.quantity > 1 && <span className="num text-ink-3"> × {p.quantity}</span>}</span>}
                    </button>
                  </Tip>
                ))}
                {here.length > 5 && <span className="num self-center text-2xs text-ink-3">+{here.length - 5}</span>}
              </div>
            </div>
          );
        })}
      </div>

    </Card>
  );
}
