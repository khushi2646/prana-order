'use client';
import { useMemo } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Flame, MoreHorizontal, MousePointerClick } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchOrder, useGauge, useProducts } from '@/lib/client';
import { fmtCt, fmtDate, fmtINR, fmtNum, isOrderClosed, lookupGaugeBySize, orderProgress, plural, timeAgo, type Order } from '@/lib/domain';
import { Badge, Button, Card, IconButton, Kbd, LinkButton, Menu } from '@/components/kit';
import { Separator } from '@/components/ui/separator';
import { ClosedBadge, DueLabel, Thumb } from '@/components/domain';
import { useOrderActions } from './actions';
import { flattenLines, lineSub, lineTitle, stonePieces } from './query';
import { AdvanceButton, StageMenu, StageStrip, goldText } from './parts';
import { WhatsApp, useOrderMenu } from './OrdersList';

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className="truncate text-sm text-ink">{children}</dd>
    </div>
  );
}

/**
 * The selected order, next to the list: its products with images, stages and stone totals, and the quick actions
 * (move a product on, mark urgent, open) so routine updates do not need the full order screen.
 */
export function OrderPreview({ order, className }: { order: Order | null; className?: string }) {
  const { byId, byCode } = useProducts();
  const { data: gauge } = useGauge();
  const { moveLine, setUrgent } = useOrderActions();
  const menu = useOrderMenu();

  const lines = useMemo(() => (order ? flattenLines([order], byId, byCode) : []), [order, byId, byCode]);
  const stones = useMemo(() => {
    let pcs = 0, ct = 0, unknown = false;
    const sizes = new Set<string>();
    for (const l of lines) for (const s of l.p.stoneLines ?? []) {
      const n = s.totalPieces ?? (s.piecesPerUnit ?? 0) * (l.p.quantity || 1);
      if (!n) continue;
      pcs += n; sizes.add(`${s.shape}|${s.size}|${s.colour}`);
      const hit = lookupGaugeBySize(gauge, s.shape, s.size);
      if (hit) ct += n * hit.caratPerStone; else unknown = true;
    }
    return { pcs, ct, sizes: sizes.size, unknown };
  }, [lines, gauge]);

  if (!order) {
    return (
      <Card pad={false} className={className} role="complementary" aria-label="Order preview">
        <div className="flex flex-col items-center px-6 py-16 text-center">
          <MousePointerClick className="h-5 w-5 text-ink-3" />
          <p className="mt-3 text-sm font-medium text-ink">Select an order</p>
          <p className="mt-1 text-xs text-ink-3">Click a row, or move with <Kbd>j</Kbd> <Kbd>k</Kbd>, to see its products here.</p>
        </div>
      </Card>
    );
  }

  const closed = isOrderClosed(order);
  const cancelled = order.products.filter(p => p.isCancelled).length;
  const pieces = lines.reduce((n, l) => n + (l.p.quantity || 1), 0);
  const lastNote = order.followUps?.length ? order.followUps[order.followUps.length - 1] : null;

  return (
    <Card pad={false} className={cn('flex min-h-0 flex-col', className)} role="complementary" aria-label={`Preview of ${order.orderId}`} data-preview={order.orderId}>
      {/* Header: who and what, with the actions */}
      <div className="px-4 pt-3 pb-3">
        <div className="flex items-center gap-1.5">
          <Link href={`/orders/${order._id}`} className="code text-md font-semibold text-ink underline-offset-2 hover:underline">{order.orderId}</Link>
          <Badge tone="neutral">{order.orderType === 'customer' ? 'Customer' : 'Stock'}</Badge>
          {closed && <ClosedBadge />}
          <span className="ml-auto flex items-center gap-1">
            <Button size="sm" aria-pressed={order.isUrgent} onClick={() => void setUrgent(order, !order.isUrgent)} data-preview-urgent
              icon={<Flame className={cn('h-3.5 w-3.5', order.isUrgent ? 'fill-danger/25 text-danger' : 'text-ink-3')} />}
              className={cn(order.isUrgent && 'border-danger/40 bg-danger-soft text-danger hover:bg-danger-soft')}>
              {order.isUrgent ? 'Urgent' : 'Mark urgent'}
            </Button>
            <Menu items={menu(order)} trigger={() => <IconButton label={`More actions for ${order.orderId}`}><MoreHorizontal className="h-4 w-4" /></IconButton>} />
          </span>
        </div>
        <p className="mt-1.5 flex items-center gap-1.5 text-sm">
          <span className="truncate font-medium text-ink">{order.customerName}</span>
          {order.phoneNumber && <span className="num text-ink-3">{order.phoneNumber}</span>}
          <WhatsApp o={order} />
        </p>
        <DueLabel order={order} className="mt-1" />
      </div>

      <Separator />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {/* Where the products are */}
        <div className="border-b border-line px-4 py-3">
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="text-xs font-medium text-ink-3">Production</h3>
            <span className="num text-xs text-ink-3">{lines.length ? `${orderProgress(order)}% through` : ''}</span>
          </div>
          <StageStrip order={order} labels />
        </div>

        {/* Products */}
        <div className="border-b border-line">
          <div className="flex items-baseline justify-between px-4 pt-3">
            <h3 className="text-xs font-medium text-ink-3">Products</h3>
            <span className="num text-xs text-ink-3">{lines.length ? `${plural(lines.length, 'product')} · ${plural(pieces, 'piece')}` : ''}{cancelled > 0 && ` · ${cancelled} cancelled`}</span>
          </div>
          {lines.length === 0
            ? <p className="px-4 pb-4 pt-2 text-sm text-ink-3">No products on this order yet. <Link href={`/orders/${order._id}`} className="font-medium text-ink underline underline-offset-2">Add products</Link></p>
            : (
              <ul className="divide-y divide-line px-4 pb-1 pt-1">
                {lines.map(l => {
                  const pcs = stonePieces(l.p), sub = lineSub(l), gold = goldText(l.p);
                  return (
                    <li key={l.key} className="flex gap-3 py-2.5" data-preview-line={l.index}>
                      <Thumb src={l.image} size={160} className="h-14 w-14 rounded-md border border-line" />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5">
                          <span className="code truncate text-sm font-semibold text-ink">{lineTitle(l.p)}</span>
                          {l.p.isVendorProduct && <Badge tone="violet">Vendor</Badge>}
                          <span className="num ml-auto shrink-0 text-xs text-ink-2">× {l.p.quantity}</span>
                        </p>
                        <p className="truncate text-xs text-ink-3">{[sub, gold, pcs ? `${fmtNum(pcs)} stones` : ''].filter(Boolean).join(' · ') || '—'}</p>
                        <div className="mt-1.5 flex items-center gap-1">
                          <StageMenu stage={l.p.stage} onChange={s => void moveLine(order, l.index, s)} />
                          <AdvanceButton stage={l.p.stage} onChange={s => void moveLine(order, l.index, s)} />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
        </div>

        {/* Stones and order details */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 px-4 py-3">
          <Fact label="Stones needed">{stones.pcs ? <span className="num">{fmtNum(stones.pcs)} pcs{stones.ct > 0 && <span className="text-ink-3"> · {stones.unknown ? '≥ ' : ''}{fmtCt(stones.ct, 2)}</span>}</span> : <span className="text-ink-3">None entered</span>}</Fact>
          <Fact label="Stone sizes">{stones.sizes ? <Link href={`/stock-check?mode=order&order=${order._id}`} className="inline-flex items-center gap-1 underline-offset-2 hover:underline"><span className="num">{plural(stones.sizes, 'size')}</span><span className="text-ink-3">·</span>Check stock<ArrowUpRight className="h-3.5 w-3.5 text-ink-3" /></Link> : <span className="text-ink-3">—</span>}</Fact>
          <Fact label="Ordered">{fmtDate(order.createdAt)}</Fact>
          <Fact label="Updated">{timeAgo(order.updatedAt || order.createdAt)}</Fact>
          {order.orderType === 'customer' && <Fact label="Target budget">{order.targetBudget != null ? <span className="num">{fmtINR(order.targetBudget)}</span> : <span className="text-ink-3">—</span>}</Fact>}
          <Fact label="Gold rate">{order.goldRate?.isFixed ? <span className="num">Fixed{order.goldRate.fixedRate ? ` · ${fmtINR(order.goldRate.fixedRate)} / g` : ''}</span> : <span className="text-ink-3">Not fixed</span>}</Fact>
        </dl>
        {(order.remarks || lastNote) && (
          <div className="space-y-2 border-t border-line px-4 py-3">
            {order.remarks && <div><p className="text-xs text-ink-3">Remarks</p><p className="whitespace-pre-wrap text-sm text-ink">{order.remarks}</p></div>}
            {lastNote && <div><p className="text-xs text-ink-3">Last follow-up · {fmtDate(lastNote.date)}</p><p className="whitespace-pre-wrap text-sm text-ink">{lastNote.notes}</p></div>}
          </div>
        )}
      </div>

      <Separator />
      <div className="flex items-center gap-2 px-4 py-2.5">
        <span className="hidden items-center gap-1 text-xs text-ink-3 2xl:flex"><Kbd>j</Kbd><Kbd>k</Kbd> move · <Kbd>u</Kbd> urgent</span>
        <LinkButton href={`/orders/${order._id}`} variant="primary" size="sm" className="ml-auto" onMouseEnter={() => prefetchOrder(order._id)}>Open order<Kbd className="ml-1 bg-primary-foreground/15 text-primary-foreground">↵</Kbd></LinkButton>
      </div>
    </Card>
  );
}
