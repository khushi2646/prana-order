'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Check, Plus } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchOrder, useLedger, useOrders, useProducts } from '@/lib/client';
import { PRODUCT_STATUSES } from '@/lib/catalog';
import {
  STAGES, STAGE_INDEX, STATUS_TONE, activeProducts, daysFromToday, dueState, fmtNum, isOrderClosed, orderProgress, plural, productTitle, stockKey, timeAgo,
  type OrderProduct, type ProductLite,
} from '@/lib/domain';
import { Card, EmptyState, LinkButton, Page, Skeleton, toneDot } from '@/components/kit';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { DueLabel, Thumb, UrgentBadge } from '@/components/domain';

type Watch = 'all' | 'late' | 'week' | 'urgent';

function PanelHead({ title, note, href, link }: { title: string; note?: React.ReactNode; href?: string; link?: string }) {
  return (
    <div className="flex h-11 items-center justify-between gap-3 border-b border-line px-4">
      <h2 className="flex items-baseline gap-2 text-sm font-semibold text-ink">{title}{note != null && <span className="num text-xs font-normal text-ink-3">{note}</span>}</h2>
      {href && <Link href={href} className="flex items-center gap-0.5 text-xs font-medium text-ink-3 hover:text-ink">{link}<ArrowUpRight className="h-3.5 w-3.5" /></Link>}
    </div>
  );
}

const imageOf = (p: OrderProduct, byId: Map<string, ProductLite>) => (p.isVendorProduct ? p.vendorReferenceImageUrl : (p.productRef && byId.get(p.productRef)?.cadImageUrl) || null);

export default function HomePage() {
  const { data: orders, isLoading } = useOrders();
  const { data: products } = useProducts();
  const { stock, stockList } = useLedger();
  const [watch, setWatch] = useState<Watch>('all');

  const byId = useMemo(() => new Map((products ?? []).map(p => [p._id, p])), [products]);

  const s = useMemo(() => {
    const all = orders ?? [];
    const open = all.filter(o => !isOrderClosed(o)).sort((a, b) => (daysFromToday(a.deliveryDate) ?? 9999) - (daysFromToday(b.deliveryDate) ?? 9999));
    const late = open.filter(o => dueState(o) === 'overdue');
    const week = open.filter(o => { const n = daysFromToday(o.deliveryDate); return n != null && n >= 0 && n <= 7; });
    const urgent = open.filter(o => o.isUrgent);
    const lines = open.flatMap(o => activeProducts(o.products).map(p => ({ o, p })));
    const stages = STAGES.map(st => ({ ...st, items: lines.filter(l => l.p.stage === st.value) }));
    const pieces = lines.reduce((n, l) => n + (l.p.quantity || 1), 0);
    // Deliveries for the next 14 days.
    const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return { d, orders: open.filter(o => daysFromToday(o.deliveryDate) === i) }; });
    const recent = [...all].sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)).slice(0, 6);
    return { all, open, late, week, urgent, lines, stages, pieces, days, recent, closed: all.length - open.length };
  }, [orders]);

  // Stones still to be bought: what open orders need before manufacturing, against the ledger.
  const short = useMemo(() => {
    const need = new Map<string, { shape: string; size: string; colour: string; need: number; orders: Set<string> }>();
    for (const { o, p } of s.lines) {
      if (STAGE_INDEX[p.stage] >= STAGE_INDEX.manufacturing) continue;
      for (const l of p.stoneLines ?? []) {
        const pcs = l.totalPieces ?? (l.piecesPerUnit ?? 0) * (p.quantity || 1);
        if (!l.shape || !l.size || !pcs) continue;
        const k = stockKey(l.shape, l.size, l.colour);
        const row = need.get(k) ?? { shape: l.shape.toUpperCase(), size: k.split('|')[1], colour: k.split('|')[2], need: 0, orders: new Set<string>() };
        row.need += pcs; row.orders.add(o._id); need.set(k, row);
      }
    }
    const rows = [...need.entries()].map(([k, r]) => ({ ...r, have: Math.max(0, stock.get(k)?.netPcs ?? 0) })).map(r => ({ ...r, gap: r.need - r.have })).filter(r => r.gap > 0).sort((a, b) => b.gap - a.gap);
    return { rows, sizes: need.size, pcs: rows.reduce((n, r) => n + r.gap, 0), orderIds: [...new Set(rows.flatMap(r => [...r.orders]))] };
  }, [s.lines, stock]);

  const cat = useMemo(() => {
    const list = products ?? [];
    return { total: list.length, by: PRODUCT_STATUSES.map(st => ({ status: st, count: list.filter(p => (p.status || 'Pending') === st).length })).filter(b => b.count > 0) };
  }, [products]);
  const stockPcs = useMemo(() => stockList.reduce((n, g) => n + g.netPcs, 0), [stockList]);

  const watched = { all: s.open, late: s.late, week: s.week, urgent: s.urgent }[watch];
  const maxDay = Math.max(1, ...s.days.map(d => d.orders.length));
  const today = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const loading = isLoading && !orders;

  const kpis: { label: string; value: number; sub: string; href: string; tone?: 'danger' | 'warn' }[] = [
    { label: 'Open orders', value: s.open.length, sub: `${s.closed} closed`, href: '/orders' },
    { label: 'Overdue', value: s.late.length, sub: s.late.length ? 'past delivery date' : 'nothing is late', href: '/orders?due=overdue', tone: s.late.length ? 'danger' : undefined },
    { label: 'Due in 7 days', value: s.week.length, sub: 'including today', href: '/orders?due=week', tone: s.week.length ? 'warn' : undefined },
    { label: 'In production', value: s.lines.length, sub: `${plural(s.pieces, 'piece')} to make`, href: '/orders?view=board' },
    { label: 'Stones to buy', value: short.pcs, sub: short.rows.length ? `across ${plural(short.rows.length, 'size')}` : 'stock covers open orders', href: '/stock-check', tone: short.pcs ? 'warn' : undefined },
  ];

  return (
    <Page title="Home" subtitle={today} actions={<LinkButton href="/orders?new=1" variant="primary" icon={<Plus className="h-4 w-4" />}>New order</LinkButton>}>
      {/* Numbers that matter today */}
      <Card pad={false} className="grid grid-cols-2 overflow-hidden sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map(k => (
          <Link key={k.label} href={k.href} className="-mb-px -mr-px border-b border-r border-line px-4 py-3 transition-colors hover:bg-sunken/60">
            <p className="text-xs font-medium text-ink-3">{k.label}</p>
            {loading ? <Skeleton className="my-1 h-7 w-12" /> : <p className={cn('num text-[26px] font-semibold leading-9 tracking-tight', k.tone === 'danger' ? 'text-danger' : k.tone === 'warn' ? 'text-warn' : 'text-ink')}>{fmtNum(k.value)}</p>}
            <p className="truncate text-xs text-ink-3">{k.sub}</p>
          </Link>
        ))}
      </Card>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Production: where every product is right now */}
          <Card pad={false} className="overflow-hidden">
            <PanelHead title="Production" note={`${plural(s.lines.length, 'product')} in open orders`} href="/orders?view=board" link="Board" />
            <div className="flex divide-x divide-line overflow-x-auto">
              {s.stages.map(st => (
                <div key={st.value} className="min-w-[150px] flex-1 p-3">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-ink-2"><span className={cn('h-2 w-2 rounded-full', toneDot(st.tone))} />{st.short}<span className="num ml-auto text-ink-3">{st.items.length}</span></p>
                  <div className="mt-2 flex flex-col gap-1">
                    {st.items.slice(0, 4).map(({ o, p }, i) => {
                      const n = daysFromToday(o.deliveryDate);
                      return (
                        <Link key={o._id + i} href={`/orders/${o._id}`} onMouseEnter={() => prefetchOrder(o._id)} className="flex items-center gap-2 rounded-md p-1 transition-colors hover:bg-sunken">
                          <Thumb src={imageOf(p, byId)} size={64} className="h-8 w-8 rounded border border-line" />
                          <span className="min-w-0 flex-1">
                            <span className="code block truncate text-xs font-medium text-ink">{productTitle(p)}</span>
                            <span className={cn('num block truncate text-2xs', n != null && n < 0 ? 'font-medium text-danger' : n === 0 ? 'font-medium text-warn' : 'text-ink-3')}>
                              {o.orderId}{n == null ? '' : n < 0 ? ` · ${-n}d late` : n === 0 ? ' · today' : ` · ${n}d`}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                    {st.items.length > 4 && <Link href="/orders?view=board" className="px-1 text-2xs text-ink-3 hover:text-ink">+{st.items.length - 4} more</Link>}
                    {st.items.length === 0 && <p className="px-1 py-2 text-2xs text-ink-3">Nothing here</p>}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Orders, most pressing first */}
          <Card pad={false} className="overflow-hidden">
            <div className="flex h-11 items-center justify-between gap-3 border-b border-line px-4">
              <h2 className="text-sm font-semibold text-ink">Orders</h2>
              <ToggleGroup type="single" size="sm" spacing={1} value={watch} onValueChange={v => { if (v) setWatch(v as Watch); }}>
                {([['all', 'Open', s.open.length], ['late', 'Overdue', s.late.length], ['week', 'This week', s.week.length], ['urgent', 'Urgent', s.urgent.length]] as const).map(([v, label, n]) => (
                  <ToggleGroupItem key={v} value={v} className="gap-1.5 text-xs text-muted-foreground aria-pressed:text-foreground">
                    {label}<span className={cn('num font-normal', v === 'late' && n > 0 ? 'text-destructive' : 'text-muted-foreground')}>{n}</span>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            {loading ? <div className="space-y-2 p-4">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>
              : watched.length === 0 ? <EmptyState className="py-10" icon={<Check />} title={watch === 'all' ? 'No open orders' : 'Nothing here'} description={watch === 'all' ? 'Create an order to start tracking it.' : 'No open orders match this filter.'} />
              : (
                <ul className="divide-y divide-line">
                  {watched.slice(0, 10).map(o => {
                    const live = activeProducts(o.products);
                    const stageCounts = STAGES.map(st => ({ st, n: live.filter(p => p.stage === st.value).length })).filter(x => x.n > 0);
                    return (
                      <li key={o._id}>
                        <Link href={`/orders/${o._id}`} onMouseEnter={() => prefetchOrder(o._id)} className="flex items-center gap-3 px-4 py-2 transition-colors hover:bg-sunken/60">
                          <span className="flex shrink-0 -space-x-2">
                            {live.slice(0, 3).map((p, i) => <Thumb key={i} src={imageOf(p, byId)} size={64} className="h-8 w-8 rounded-md border border-line ring-2 ring-surface" />)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="code whitespace-nowrap text-sm font-medium text-ink">{o.orderId}</span>
                              <span className="truncate text-sm text-ink-2">{o.customerName}</span>
                              {o.isUrgent && <UrgentBadge />}
                            </span>
                            <span className="mt-0.5 flex items-center gap-2.5 text-xs text-ink-3">
                              {stageCounts.map(({ st, n }) => <span key={st.value} className="flex items-center gap-1"><span className={cn('h-1.5 w-1.5 rounded-full', toneDot(st.tone))} />{st.short}{n > 1 && <span className="num">×{n}</span>}</span>)}
                            </span>
                          </span>
                          <span className="hidden w-28 items-center gap-2 md:flex">
                            <span className="flex h-1 flex-1 gap-px overflow-hidden rounded-full">{STAGES.slice(1).map((st, i) => <span key={st.value} className={cn('flex-1', orderProgress(o) >= (i + 1) * 25 ? 'bg-ink' : 'bg-line')} />)}</span>
                            <span className="num w-8 text-right text-xs text-ink-3">{orderProgress(o)}%</span>
                          </span>
                          <DueLabel order={o} className="hidden w-44 justify-end sm:flex" /><DueLabel order={o} showDate={false} className="sm:hidden" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            {watched.length > 10 && <Link href="/orders" className="block border-t border-line px-4 py-2 text-xs font-medium text-ink-3 hover:text-ink">View all {watched.length} orders</Link>}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {/* Deliveries over the next two weeks */}
          <Card pad={false} className="overflow-hidden">
            <PanelHead title="Deliveries" note="next 14 days" href="/orders?due=week" link="Orders" />
            <div className="px-4 pb-3 pt-4">
              <div className="grid grid-cols-[repeat(14,minmax(0,1fr))] items-end gap-1">
                {s.days.map(({ d, orders: os }, i) => (
                  <div key={i} className="flex flex-col items-center gap-1" title={os.length ? `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}: ${os.map(o => o.orderId).join(', ')}` : undefined}>
                    <span className="flex h-12 w-full items-end">
                      <span className={cn('w-full rounded-sm', os.length ? (i === 0 ? 'bg-warn' : 'bg-ink') : 'bg-line')} style={{ height: os.length ? `${Math.max(22, (os.length / maxDay) * 100)}%` : 2 }} />
                    </span>
                    <span className={cn('num text-2xs', i === 0 ? 'font-semibold text-ink' : d.getDay() === 0 ? 'text-ink-3/60' : 'text-ink-3')}>{d.getDate()}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 space-y-1">
                {s.late.length > 0 && <Link href="/orders?due=overdue" className="flex items-center justify-between text-xs text-danger hover:underline"><span>{plural(s.late.length, 'order')} already overdue</span><ArrowUpRight className="h-3.5 w-3.5" /></Link>}
                {s.days.filter(d => d.orders.length).slice(0, 3).flatMap(d => d.orders.map(o => (
                  <Link key={o._id} href={`/orders/${o._id}`} className="flex items-center justify-between gap-2 text-xs text-ink-2 hover:text-ink">
                    <span className="truncate"><span className="code font-medium text-ink">{o.orderId}</span> {o.customerName}</span><DueLabel order={o} className="!text-xs" />
                  </Link>
                )))}
                {s.late.length === 0 && s.days.every(d => !d.orders.length) && <p className="text-xs text-ink-3">Nothing is due in the next two weeks.</p>}
              </div>
            </div>
          </Card>

          {/* Stones to buy */}
          <Card pad={false} className="overflow-hidden">
            <PanelHead title="Stones to buy" note={short.rows.length ? `${fmtNum(short.pcs)} pcs short` : undefined}
              href={short.orderIds.length ? `/stock-check?mode=order&order=${short.orderIds.join(',')}` : '/stock-check'} link="Stock check" />
            {short.rows.length === 0
              ? <p className="flex items-center gap-2 px-4 py-4 text-sm text-ink-2"><Check className="h-4 w-4 text-ok" />Stock covers every open order not yet in manufacturing.</p>
              : (
                <ul className="divide-y divide-line">
                  {short.rows.slice(0, 6).map(r => (
                    <li key={r.shape + r.size + r.colour} className="flex items-center gap-3 px-4 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-ink"><span className="font-medium">{r.shape}</span> <span className="code">{r.size}</span>{r.colour !== 'WHITE' && <span className="text-ink-3"> · {r.colour}</span>}</span>
                        <span className="mt-1 flex h-1 overflow-hidden rounded-full bg-danger-soft"><span className="bg-ink" style={{ width: `${(r.have / r.need) * 100}%` }} /></span>
                      </span>
                      <span className="num shrink-0 text-right text-xs text-ink-3">{fmtNum(r.have)} of {fmtNum(r.need)}<span className="block font-semibold text-danger">short {fmtNum(r.gap)}</span></span>
                    </li>
                  ))}
                  {short.rows.length > 6 && <li className="px-4 py-2 text-xs text-ink-3">and {short.rows.length - 6} more sizes</li>}
                </ul>
              )}
            <div className="flex items-center justify-between border-t border-line px-4 py-2 text-xs text-ink-3">
              <span className="num">{fmtNum(stockPcs)} pcs in stock · {plural(stockList.length, 'size')}</span>
              <Link href="/ledger?tab=new" className="font-medium text-ink-2 hover:text-ink">Add ledger entry</Link>
            </div>
          </Card>

          {/* Catalogue */}
          <Card pad={false} className="overflow-hidden">
            <PanelHead title="Catalogue" note={`${fmtNum(cat.total)} designs`} href="/products" link="Open" />
            <div className="px-4 py-3">
              <div className="flex h-1.5 gap-px overflow-hidden rounded-full">
                {cat.by.map(b => <span key={b.status} className={toneDot(STATUS_TONE[b.status] ?? 'neutral')} style={{ width: `${(b.count / Math.max(1, cat.total)) * 100}%` }} />)}
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1">
                {cat.by.map(b => (
                  <Link key={b.status} href={`/products?status=${encodeURIComponent(b.status)}`} className="flex items-center gap-2 text-xs text-ink-2 hover:text-ink">
                    <span className={cn('h-1.5 w-1.5 rounded-full', toneDot(STATUS_TONE[b.status] ?? 'neutral'))} /><span className="flex-1 truncate">{b.status}</span><span className="num text-ink">{b.count}</span>
                  </Link>
                ))}
              </div>
            </div>
          </Card>

          {/* Recently touched */}
          <Card pad={false} className="overflow-hidden">
            <PanelHead title="Recently updated" />
            <ul className="py-1">
              {s.recent.map(o => (
                <li key={o._id}>
                  <Link href={`/orders/${o._id}`} onMouseEnter={() => prefetchOrder(o._id)} className="flex items-center gap-2 px-4 py-1.5 text-sm hover:bg-sunken/60">
                    <span className="code font-medium text-ink">{o.orderId}</span><span className="min-w-0 flex-1 truncate text-ink-2">{o.customerName}</span><span className="num text-xs text-ink-3">{timeAgo(o.updatedAt || o.createdAt)}</span>
                  </Link>
                </li>
              ))}
              {s.recent.length === 0 && <li className="px-4 py-3 text-sm text-ink-3">No orders yet.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </Page>
  );
}
