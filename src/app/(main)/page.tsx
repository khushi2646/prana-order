'use client';
import { useMemo } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowRight, CalendarClock, ClipboardList, Flame, Gem, PackagePlus, PackageSearch, Plus, Shapes } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchOrder, useLedger, useOrders, useProducts } from '@/lib/client';
import { PRODUCT_STATUSES } from '@/lib/catalog';
import { STAGES, STATUS_TONE, activeProducts, daysFromToday, dueState, fmtCt, fmtNum, isOrderClosed, orderProgress, plural, timeAgo, type Order } from '@/lib/domain';
import { Card, EmptyState, LinkButton, Page, Progress, SectionTitle, Skeleton, Stat, toneDot } from '@/components/ui';
import { DueLabel, OrderTypeBadge, UrgentBadge } from '@/components/domain';

function greeting() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }

function OrderRow({ o }: { o: Order }) {
  const live = activeProducts(o.products);
  return (
    <Link href={`/orders/${o._id}`} onMouseEnter={() => prefetchOrder(o._id)} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-sunken/60">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2">
          <span className="code font-semibold text-ink">{o.orderId}</span>
          <span className="truncate text-base text-ink">{o.customerName}</span>
          {o.isUrgent && <UrgentBadge />}
        </p>
        <p className="mt-0.5 text-xs text-ink-3">{plural(live.length, 'product')} · {orderProgress(o)}% through production</p>
      </div>
      <div className="hidden w-24 sm:block"><Progress value={orderProgress(o)} /></div>
      <DueLabel order={o} className="w-44 justify-end" />
    </Link>
  );
}

export default function DashboardPage() {
  const { data: orders, isLoading: lo } = useOrders();
  const { data: products } = useProducts();
  const { data: ledger, stockList } = useLedger();

  const s = useMemo(() => {
    const all = orders ?? [];
    const open = all.filter(o => !isOrderClosed(o));
    const overdue = open.filter(o => dueState(o) === 'overdue');
    const week = open.filter(o => { const n = daysFromToday(o.deliveryDate); return n != null && n >= 0 && n <= 7; });
    const urgent = open.filter(o => o.isUrgent);
    const stage = STAGES.map(st => ({ ...st, count: open.reduce((n, o) => n + activeProducts(o.products).filter(p => p.stage === st.value).length, 0) }));
    const lines = stage.reduce((n, x) => n + x.count, 0);
    const attention = [...new Map([...overdue, ...urgent, ...week].map(o => [o._id, o])).values()]
      .sort((a, b) => (daysFromToday(a.deliveryDate) ?? 9999) - (daysFromToday(b.deliveryDate) ?? 9999)).slice(0, 8);
    const recent = [...all].sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)).slice(0, 6);
    return { open, overdue, week, urgent, stage, lines, attention, recent, closed: all.length - open.length };
  }, [orders]);

  const cat = useMemo(() => {
    const list = products ?? [];
    const by = PRODUCT_STATUSES.map(st => ({ status: st, count: list.filter(p => (p.status || 'Pending') === st).length }));
    return { total: list.length, by, noImage: list.filter(p => !p.cadImageUrl).length };
  }, [products]);

  const stock = useMemo(() => {
    const pcs = stockList.reduce((n, g) => n + g.netPcs, 0), ct = stockList.reduce((n, g) => n + g.netCt, 0);
    return { pcs, ct, rows: stockList.length, negative: stockList.filter(g => g.netPcs < 0).length, entries: ledger?.entries.length ?? 0 };
  }, [stockList, ledger]);

  const today = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  return (
    <Page title={greeting()} subtitle={today}
      actions={<>
        <LinkButton href="/products?new=1" icon={<PackagePlus className="h-4 w-4" />}>New product</LinkButton>
        <LinkButton href="/orders?new=1" variant="primary" icon={<Plus className="h-4 w-4" />}>New order</LinkButton>
      </>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {lo && !orders ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[104px] rounded-lg" />) : <>
          <Link href="/orders"><Stat label="Open orders" value={fmtNum(s.open.length)} sub={`${plural(s.lines, 'product')} in production · ${s.closed} closed`} icon={<ClipboardList />} tone="brand" className="h-full transition-shadow hover:shadow-lift" /></Link>
          <Link href="/orders?due=overdue"><Stat label="Overdue" value={fmtNum(s.overdue.length)} sub={s.overdue.length ? 'Past the delivery date' : 'Nothing is late'} icon={<AlertCircle />} tone={s.overdue.length ? 'danger' : 'ok'} className="h-full transition-shadow hover:shadow-lift" /></Link>
          <Link href="/orders?due=week"><Stat label="Due in 7 days" value={fmtNum(s.week.length)} sub="Including today" icon={<CalendarClock />} tone="warn" className="h-full transition-shadow hover:shadow-lift" /></Link>
          <Link href="/orders?urgent=1"><Stat label="Urgent" value={fmtNum(s.urgent.length)} sub="Marked urgent and still open" icon={<Flame />} tone="gold" className="h-full transition-shadow hover:shadow-lift" /></Link>
        </>}
      </div>

      <Card className="mt-4">
        <SectionTitle action={<Link href="/orders?view=board" className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">Open the board <ArrowRight className="h-3.5 w-3.5" /></Link>}>Production pipeline</SectionTitle>
        {s.lines === 0 ? <p className="py-2 text-sm text-ink-3">No products are in production right now.</p> : (
          <>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-sunken">
              {s.stage.map(st => st.count > 0 && <div key={st.value} className={cn('h-full border-r-2 border-surface last:border-r-0', toneDot(st.tone))} style={{ width: `${(st.count / s.lines) * 100}%` }} title={`${st.label}: ${st.count}`} />)}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5">
              {s.stage.map(st => (
                <Link key={st.value} href={`/orders?view=board`} className="group">
                  <p className="flex items-center gap-1.5 text-xs text-ink-3"><span className={cn('h-2 w-2 rounded-full', toneDot(st.tone))} />{st.label}</p>
                  <p className="num mt-0.5 text-xl font-semibold text-ink group-hover:text-brand">{st.count}</p>
                </Link>
              ))}
            </div>
          </>
        )}
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card pad={false}>
          <div className="px-4 pt-4"><SectionTitle count={s.attention.length} action={<Link href="/orders" className="text-sm font-medium text-brand hover:underline">All orders</Link>}>Needs attention</SectionTitle></div>
          {s.attention.length === 0
            ? <EmptyState className="py-10" icon={<ClipboardList />} title="All clear" description="No overdue, urgent or soon-due orders." />
            : <div className="divide-y divide-line border-t border-line">{s.attention.map(o => <OrderRow key={o._id} o={o} />)}</div>}
        </Card>

        <div className="flex flex-col gap-4">
          <Card>
            <SectionTitle action={<Link href="/products" className="text-sm font-medium text-brand hover:underline">Catalogue</Link>}>Catalogue</SectionTitle>
            <p className="num text-[26px] font-semibold leading-8 text-ink">{fmtNum(cat.total)} <span className="text-sm font-normal text-ink-3">designs</span></p>
            <div className="mt-3 space-y-1.5">
              {cat.by.filter(b => b.count > 0).map(b => (
                <Link key={b.status} href={`/products?status=${encodeURIComponent(b.status)}`} className="flex items-center gap-2 text-sm text-ink-2 hover:text-ink">
                  <span className={cn('h-2 w-2 rounded-full', toneDot(STATUS_TONE[b.status] ?? 'neutral'))} />
                  <span className="flex-1">{b.status}</span><span className="num font-medium text-ink">{b.count}</span>
                </Link>
              ))}
            </div>
            {cat.noImage > 0 && <p className="mt-3 border-t border-line pt-2.5 text-xs text-ink-3">{plural(cat.noImage, 'design')} without a CAD image</p>}
          </Card>
          <Card>
            <SectionTitle action={<Link href="/ledger" className="text-sm font-medium text-brand hover:underline">Ledger</Link>}>Diamond stock</SectionTitle>
            <p className="num text-[26px] font-semibold leading-8 text-ink">{fmtNum(stock.pcs)} <span className="text-sm font-normal text-ink-3">pcs · {fmtCt(stock.ct)}</span></p>
            <p className="mt-1 text-xs text-ink-3">{plural(stock.rows, 'size')} in stock · {plural(stock.entries, 'ledger entry', 'ledger entries')}</p>
            {stock.negative > 0 && <p className="mt-2 flex items-center gap-1.5 text-sm text-danger"><AlertCircle className="h-3.5 w-3.5" />{plural(stock.negative, 'size')} below zero in the ledger</p>}
            <div className="mt-3 flex gap-2">
              <LinkButton size="sm" href="/ledger?tab=new" icon={<Gem className="h-3.5 w-3.5" />}>New entry</LinkButton>
              <LinkButton size="sm" href="/stock-check" icon={<PackageSearch className="h-3.5 w-3.5" />}>Stock check</LinkButton>
            </div>
          </Card>
        </div>
      </div>

      <Card pad={false} className="mt-4">
        <div className="px-4 pt-4"><SectionTitle>Recently updated</SectionTitle></div>
        {s.recent.length === 0
          ? <EmptyState className="py-10" icon={<Shapes />} title="No orders yet" action={<LinkButton href="/orders?new=1" variant="primary">Create the first order</LinkButton>} />
          : (
            <div className="divide-y divide-line border-t border-line">
              {s.recent.map(o => (
                <Link key={o._id} href={`/orders/${o._id}`} onMouseEnter={() => prefetchOrder(o._id)} className="flex items-center gap-3 px-4 py-2 text-base transition-colors hover:bg-sunken/60">
                  <span className="code w-20 shrink-0 font-semibold text-ink">{o.orderId}</span>
                  <span className="min-w-0 flex-1 truncate text-ink">{o.customerName}</span>
                  <OrderTypeBadge type={o.orderType} />
                  <span className="hidden w-28 text-right text-xs text-ink-3 sm:block">{timeAgo(o.updatedAt || o.createdAt)}</span>
                </Link>
              ))}
            </div>
          )}
      </Card>
    </Page>
  );
}
