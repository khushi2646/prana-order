'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, ClipboardCopy, ClipboardList, Download, Layers, Plus, Printer, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchOrder, useGauge, useLedger, useOrders, useProducts, useProductsFull } from '@/lib/client';
import {
  STAGES, STAGE_INDEX, activeProducts, daysFromToday, fmtDate, fmtDateShort, fmtINR, fmtNum, isOrderClosed, plural, todayInput,
  type Order, type OrderProduct, type ProductLite,
} from '@/lib/domain';
import { Button, Card, Chip, Combobox, EmptyState, ErrorNote, Page, Segmented, Skeleton, Tip, toast, toneDot, type ComboOption } from '@/components/kit';
import { Badge } from '@/components/ui/badge';
import { DueLabel, ProductPicker, Thumb, UrgentBadge } from '@/components/domain';
import { useQuery } from '@/components/ledger/url';
import { exportStockCheck } from './export';
import { SECTIONS, checkOrders, checkProducts, costOf, shoppingList, sortLines, summarise, summariseCost, type LineCost } from './logic';
import { ResultSection } from './Results';

type Mode = 'order' | 'product';
const ids = (v: string) => [...new Set(v.split(',').map(s => s.trim()).filter(Boolean))];
const dueRank = (o: Order) => daysFromToday(o.deliveryDate) ?? 9999;

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return; } catch { /* older browsers, or the page is not focused */ }
  const box = document.createElement('textarea');
  box.value = text; box.style.position = 'fixed'; box.style.opacity = '0';
  document.body.appendChild(box); box.select();
  const ok = document.execCommand('copy'); box.remove();
  if (!ok) throw new Error('The list could not be copied. Use Export Excel instead.');
}

/** Short due text for a chip: "30 Dec · 8d", late in red, today in amber. */
function Due({ order }: { order: Order }) {
  if (isOrderClosed(order)) return <span className="text-xs text-ink-3">closed</span>;
  const n = daysFromToday(order.deliveryDate);
  if (n == null) return <span className="text-xs text-ink-3">no date</span>;
  return (
    <span className={cn('num whitespace-nowrap text-xs', n < 0 ? 'font-medium text-danger' : n === 0 ? 'font-medium text-warn' : 'text-ink-3')}>
      {fmtDateShort(order.deliveryDate)} · {n < 0 ? `${-n}d late` : n === 0 ? 'today' : `${n}d`}
    </span>
  );
}

const chip = 'h-7 max-w-full gap-0 rounded-md px-0 text-sm font-normal';
const chipX = 'no-print mr-0.5 size-6 shrink-0 rounded-sm p-0 text-ink-3';

export default function StockCheckView() {
  const q = useQuery();
  const orderParam = q.get('order'), productParam = q.get('products');
  const orderIds = useMemo(() => ids(orderParam), [orderParam]);
  const productIds = useMemo(() => ids(productParam), [productParam]);
  const mode: Mode = q.get('mode') === 'product' || (!q.get('mode') && productIds.length > 0 && orderIds.length === 0) ? 'product' : 'order';
  const onlyShort = q.get('short') === '1';

  const { data: orders, isLoading: ordersLoading, error: ordersError } = useOrders();
  const { data: catalogue, byId: liteById, isLoading: catalogueLoading } = useProducts();
  const { data: ledger, stock, stockList, isLoading: ledgerLoading, error: ledgerError, mutate: reloadLedger } = useLedger();
  const { data: gauge } = useGauge();
  const [pick, setPick] = useState('');
  const [exporting, setExporting] = useState(false);

  const selectedOrders = useMemo(() => orderIds.map(id => orders?.find(o => o._id === id)).filter((o): o is Order => !!o), [orderIds, orders]);
  const selectedProducts = useMemo(() => productIds.map(id => liteById.get(id)).filter((p): p is ProductLite => !!p), [productIds, liteById]);

  // Full catalogue products: the stone lines to check (By product) or the stone types of the ordered designs (By order).
  const needIds = useMemo(() => (mode === 'product' ? productIds : selectedOrders.flatMap(o => activeProducts(o.products).map(p => p.productRef))), [mode, productIds, selectedOrders]);
  const full = useProductsFull(needIds);

  // Ready-made groups of open orders, soonest delivery first.
  const groups = useMemo(() => {
    const open = (orders ?? []).filter(o => !isOrderClosed(o)).sort((a, b) => dueRank(a) - dueRank(b) || a.orderId.localeCompare(b.orderId));
    const days = (o: Order) => daysFromToday(o.deliveryDate);
    return {
      open,
      quick: [
        { key: 'open', label: 'All open orders', list: open },
        { key: 'late', label: 'Overdue', list: open.filter(o => { const n = days(o); return n != null && n < 0; }) },
        { key: 'week', label: 'Due in 7 days', list: open.filter(o => { const n = days(o); return n != null && n >= 0 && n <= 7; }) },
        { key: 'pre', label: 'Not yet in manufacturing', list: open.filter(o => activeProducts(o.products).some(p => STAGE_INDEX[p.stage] < STAGE_INDEX.manufacturing)) },
      ],
    };
  }, [orders]);

  const orderOptions = useMemo<ComboOption[]>(() => {
    const taken = new Set(orderIds);
    const rank = (o: Order) => (isOrderClosed(o) ? 1 : 0);
    return [...(orders ?? [])].filter(o => !taken.has(o._id))
      .sort((a, b) => rank(a) - rank(b) || dueRank(a) - dueRank(b) || b.orderId.localeCompare(a.orderId))
      .map(o => ({ value: o._id, label: `${o.orderId} · ${o.customerName}`, keywords: activeProducts(o.products).map(p => p.productCode).join(' '),
        hint: isOrderClosed(o) ? 'Closed' : o.deliveryDate ? `Due ${fmtDateShort(o.deliveryDate)}` : 'No due date' }));
  }, [orders, orderIds]);
  const productOptions = useMemo<ComboOption[]>(() => {
    const taken = new Set(productIds);
    return (catalogue ?? []).filter(p => !taken.has(p._id)).map(p => ({ value: p._id, label: p.designNumber, hint: [p.category, p.style].filter(Boolean).join(' · '), keywords: `${p.category ?? ''} ${p.style ?? ''} ${p.queueCode ?? ''}` }));
  }, [catalogue, productIds]);

  const setOrders = (list: string[]) => q.set({ mode: 'order', order: [...new Set(list)].join(',') });
  const setProducts = (list: string[]) => q.set({ mode: 'product', products: [...new Set(list)].join(',') });

  const count = mode === 'order' ? selectedOrders.length : productIds.length;
  const waiting = count > 0 && ((ledgerLoading && !ledger) || (needIds.some(Boolean) && full.isLoading && !full.data));
  const all = useMemo(() => {
    if (!ledger || count === 0) return [];
    if (mode === 'order') return sortLines(checkOrders(selectedOrders, full.byId, stock, stockList));
    return sortLines(checkProducts(productIds.map(id => full.byId.get(id)).filter(p => !!p), stock, stockList));
  }, [ledger, count, mode, selectedOrders, productIds, full.byId, stock, stockList]);
  const sum = useMemo(() => summarise(all), [all]);
  const costs = useMemo(() => new Map<string, LineCost>(all.map(l => [l.key, costOf(l, gauge)])), [all, gauge]);
  const money = useMemo(() => summariseCost(all, costs), [all, costs]);
  const needPcs = useMemo(() => all.reduce((n, l) => n + l.required, 0), [all]);
  const shown = onlyShort ? all.filter(l => l.shortfall > 0) : all;

  // How many of each order's stones are short in the combined requirement (shown on its chip).
  const shortByOrder = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of all) if (l.shortfall > 0) for (const k of new Set(l.refs.map(r => r.orderKey))) if (k) map.set(k, (map.get(k) ?? 0) + 1);
    return map;
  }, [all]);

  const names = mode === 'order' ? selectedOrders.map(o => o.orderId) : selectedProducts.map(p => p.designNumber);
  const what = mode === 'order'
    ? `${selectedOrders.length === 1 ? 'Order' : 'Orders'}: ${selectedOrders.map(o => `${o.orderId} (${o.customerName})`).join(', ')}`
    : `${selectedProducts.length === 1 ? 'Product' : 'Products'}: ${names.join(', ')}`;

  const runExport = async () => {
    setExporting(true);
    try {
      const tag = names.length <= 3 ? names.join('_') : `${names.length}-${mode === 'order' ? 'orders' : 'products'}`;
      await exportStockCheck({
        title: `Stock check — ${what}`,
        note: `${fmtDate(new Date())} · ${onlyShort ? 'Shortfalls only' : 'All stone lines'} · ${plural(shown.length, 'line')}`,
        lines: shown, fileName: `stock-check-${tag.replace(/[^\w.-]+/g, '-')}-${todayInput()}.xlsx`,
      });
    } catch (e) { toast.error(e); } finally { setExporting(false); }
  };
  const copyList = async () => {
    const text = shoppingList(all, costs, `Stones to buy · ${fmtDate(new Date())}\nFor ${mode === 'order' ? (names.length === 1 ? 'order' : 'orders') : names.length === 1 ? 'product' : 'products'} ${names.join(', ')}`);
    try { await copyText(text); toast.success(`Shopping list copied: ${plural(sum.short, 'size')}, ${fmtNum(sum.shortPcs)} pcs`); } catch (e) { toast.error(e); }
  };

  const loadingLists = mode === 'order' ? ordersLoading && !orders : catalogueLoading && !catalogue;
  const missing = mode === 'order' ? orderIds.length - selectedOrders.length : productIds.length - selectedProducts.length;
  const imageOf = (p: OrderProduct) => (p.isVendorProduct ? p.vendorReferenceImageUrl : (p.productRef && liteById.get(p.productRef)?.cadImageUrl) || null);

  const kpis: { label: string; value: React.ReactNode; sub: string; tone?: 'danger' | 'warn' | 'ok'; id: string }[] = [
    { id: 'lines', label: 'Stone lines', value: fmtNum(sum.lines), sub: `${fmtNum(needPcs)} pcs for ${mode === 'order' ? plural(selectedOrders.length, 'order') : plural(count, 'product')}` },
    { id: 'covered', label: 'Covered by stock', value: fmtNum(sum.ok), sub: sum.short === 0 ? 'everything needed is in stock' : `of ${fmtNum(sum.lines)} lines`, tone: sum.short === 0 ? 'ok' : undefined },
    { id: 'short', label: 'Short', value: fmtNum(sum.short), sub: sum.short ? 'lines short of stock' : 'nothing is short', tone: sum.short ? 'danger' : undefined },
    { id: 'buy', label: 'Pieces to buy', value: fmtNum(sum.shortPcs), sub: sum.shortPcs ? (money.carats ? `about ${money.carats.toFixed(2)} ct` : 'weight not in the gauge') : 'no purchase needed', tone: sum.shortPcs ? 'danger' : undefined },
    { id: 'cost', label: 'Estimated cost', value: sum.short === 0 ? fmtINR(0) : !gauge ? '—' : money.priced ? `${money.nearest ? '≈ ' : ''}${fmtINR(money.total)}` : '—',
      sub: sum.short === 0 ? 'nothing to buy' : !gauge ? 'loading gauge rates' : money.priced === 0 ? 'no gauge rate for these sizes'
        : [money.unpriced ? `${money.priced} of ${sum.short} priced` : 'at gauge rates', money.nearest ? `${money.nearest} by nearest size` : ''].filter(Boolean).join(' · ') },
  ];

  return (
    <Page title="Stock check" subtitle="What orders or designs need, against the diamond ledger"
      actions={all.length > 0 && <span className="no-print flex items-center gap-2">
        <Tip label="Shape, size, colour and pieces short, as text for a message"><Button icon={<ClipboardCopy className="h-4 w-4" />} disabled={sum.short === 0} onClick={() => void copyList()}><span className="hidden sm:inline">Copy shopping list</span><span className="sm:hidden">Copy list</span></Button></Tip>
        <Button icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}><span className="hidden sm:inline">Print</span></Button>
        <Button variant="primary" icon={<Download className="h-4 w-4" />} loading={exporting} disabled={shown.length === 0} onClick={() => void runExport()}>{onlyShort ? 'Export shortfalls' : 'Export Excel'}</Button>
      </span>}>

      {/* What to check */}
      <Card pad={false} className="no-print">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
          <Segmented<Mode> value={mode} onChange={m => q.set({ mode: m }, { push: true })}
            options={[{ value: 'order', label: 'By order', icon: <ClipboardList /> }, { value: 'product', label: 'By product', icon: <Layers /> }]} />
          <div className="min-w-[220px] max-w-sm flex-1">
            {mode === 'order'
              ? <Combobox key="order" value={pick} allowCustom={false} options={orderOptions} disabled={loadingLists}
                  placeholder={loadingLists ? 'Loading orders…' : 'Add an order: id, customer or design'} emptyText="No order matches"
                  onChange={v => { if (v) { setOrders([...orderIds, v]); setPick(''); } }} />
              : <Combobox key="product" value={pick} allowCustom={false} options={productOptions} disabled={loadingLists}
                  placeholder={loadingLists ? 'Loading catalogue…' : 'Add a product: design number, category or style'} emptyText="No product matches"
                  onChange={v => { if (v) { setProducts([...productIds, v]); setPick(''); } }} />}
          </div>
          {mode === 'order' && (
            <div className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-1.5 overflow-x-auto px-1 sm:mx-0 sm:w-auto sm:flex-wrap sm:px-0" data-testid="quick-add">
              {groups.quick.map(g => {
                const on = g.list.length > 0 && g.list.every(o => orderIds.includes(o._id));
                const take = new Set(g.list.map(o => o._id));
                return (
                  <Chip key={g.key} active={on} count={g.list.length} className={cn(g.list.length === 0 && 'pointer-events-none opacity-50')}
                    onClick={() => setOrders(on ? orderIds.filter(id => !take.has(id)) : [...orderIds, ...take])}>
                    {on ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5 opacity-60" />}{g.label}
                  </Chip>
                );
              })}
            </div>
          )}
        </div>

        {count > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-4 py-2.5" data-testid="picked">
            {mode === 'order'
              ? selectedOrders.map(o => {
                const n = shortByOrder.get(o._id) ?? 0;
                return (
                  <Badge key={o._id} variant="outline" className={chip} data-picked={o.orderId}>
                    <Link href={`/orders/${o._id}`} onMouseEnter={() => prefetchOrder(o._id)} className="flex min-w-0 items-center gap-1.5 pl-2 pr-1.5 hover:underline">
                      <span className="code font-medium text-ink">{o.orderId}</span>
                      <span className="hidden max-w-[120px] truncate text-ink-2 sm:inline">{o.customerName}</span>
                      <Due order={o} />
                    </Link>
                    {!waiting && all.length > 0 && (n > 0
                      ? <Tip label={`${plural(n, 'stone')} this order needs ${n === 1 ? 'is' : 'are'} short in the combined requirement.`}><span className="num mr-1 cursor-help rounded bg-danger-soft px-1 text-2xs font-medium leading-4 text-danger">{n} short</span></Tip>
                      : <Tip label="Every stone this order needs is covered."><Check className="mr-1 h-3.5 w-3.5 text-ok" /></Tip>)}
                    <Button variant="ghost" size="xs" onClick={() => setOrders(orderIds.filter(id => id !== o._id))} aria-label={`Remove ${o.orderId}`} className={chipX}><X /></Button>
                  </Badge>
                );
              })
              : selectedProducts.map(p => (
                <Badge key={p._id} variant="outline" className={chip} data-picked={p.designNumber}>
                  <Link href={`/products/${p._id}`} className="flex min-w-0 items-center gap-1.5 pl-0.5 pr-1.5 hover:underline">
                    <Thumb src={p.cadImageUrl} size={64} className="h-6 w-6 rounded border border-line" />
                    <span className="code font-medium text-ink">{p.designNumber}</span>
                    {p.category && <span className="hidden max-w-[120px] truncate text-xs text-ink-3 sm:inline">{p.category}</span>}
                  </Link>
                  <Button variant="ghost" size="xs" onClick={() => setProducts(productIds.filter(id => id !== p._id))} aria-label={`Remove ${p.designNumber}`} className={chipX}><X /></Button>
                </Badge>
              ))}
            {count > 1 && <Button size="sm" variant="ghost" onClick={() => (mode === 'order' ? setOrders([]) : setProducts([]))}>Clear all</Button>}
          </div>
        )}
        {missing > 0 && !loadingLists && <p className="border-t border-line px-4 py-2 text-xs text-warn">{plural(missing, mode === 'order' ? 'order' : 'product')} in this link could not be found.</p>}
      </Card>

      {count > 0 && <p className="mb-3 hidden text-sm text-ink-2 print:block">{what} · {fmtDate(new Date())}{onlyShort ? ' · shortfalls only' : ''}</p>}
      {ledgerError && !ledger && <ErrorNote className="mt-4" onRetry={() => void reloadLedger()}>The diamond ledger could not be loaded.</ErrorNote>}
      {ordersError && !orders && mode === 'order' && <ErrorNote className="mt-4">Orders could not be loaded.</ErrorNote>}
      {full.error && !full.data && count > 0 && <ErrorNote className="mt-4" onRetry={() => void full.mutate()}>{mode === 'product' ? 'The stone lines of these products could not be loaded.' : 'Stone types could not be looked up, so lines are split by colour only.'}</ErrorNote>}

      {count === 0 ? (
        mode === 'order' ? (
          <Card pad={false} className="mt-4">
            <div className="flex h-11 items-center justify-between gap-3 border-b border-line px-4">
              <h2 className="flex items-baseline gap-2 text-sm font-semibold text-ink">Open orders<span className="text-xs font-normal text-ink-3">pick one, or add several to see their combined requirement</span></h2>
              {groups.open.length > 1 && <Button size="sm" onClick={() => setOrders(groups.open.map(o => o._id))}>Check all {groups.open.length}</Button>}
            </div>
            {loadingLists ? <div className="space-y-2 p-4">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>
              : groups.open.length === 0 ? <EmptyState className="py-10" icon={<Check />} title="No open orders" description="Search above to check a closed order, or switch to By product." />
              : (
                <ul className="divide-y divide-line">
                  {groups.open.map(o => {
                    const live = activeProducts(o.products);
                    const stones = live.flatMap(p => p.stoneLines ?? []);
                    const stages = STAGES.map(st => ({ st, n: live.filter(p => p.stage === st.value).length })).filter(x => x.n > 0);
                    return (
                      <li key={o._id}>
                        <Button variant="ghost" data-open-order={o.orderId} onClick={() => setOrders([o._id])} className="h-auto w-full justify-start gap-3 rounded-none border-0 px-4 py-2 text-left font-normal whitespace-normal hover:bg-sunken/60 dark:hover:bg-sunken/60">
                          <span className="hidden shrink-0 -space-x-2 sm:flex">
                            {live.slice(0, 3).map((p, i) => <Thumb key={i} src={imageOf(p)} size={64} className="h-8 w-8 rounded-md border border-line ring-2 ring-surface" />)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="code whitespace-nowrap text-sm font-medium text-ink">{o.orderId}</span>
                              <span className="truncate text-sm text-ink-2">{o.customerName}</span>
                              {o.isUrgent && <UrgentBadge />}
                            </span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-xs text-ink-3">
                              {stages.map(({ st, n }) => <span key={st.value} className="flex items-center gap-1"><span className={cn('h-1.5 w-1.5 rounded-full', toneDot(st.tone))} />{st.short}{n > 1 && <span className="num">×{n}</span>}</span>)}
                              <span className="num">{stones.length ? `${plural(stones.length, 'stone line')} · ${fmtNum(stones.reduce((n, l) => n + (l.totalPieces ?? 0), 0))} pcs` : 'no stone lines yet'}</span>
                            </span>
                          </span>
                          <DueLabel order={o} className="hidden justify-end sm:inline-flex" />
                          <span className="sm:hidden"><Due order={o} /></span>
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
          </Card>
        ) : (
          <Card pad={false} className="mt-4">
            <div className="flex h-11 items-center gap-3 border-b border-line px-4">
              <h2 className="flex items-baseline gap-2 text-sm font-semibold text-ink">Pick products<span className="text-xs font-normal text-ink-3">add several designs to see what one piece of each needs in total</span></h2>
            </div>
            <div className="p-4"><ProductPicker limit={12} onPick={p => setProducts([...productIds, p._id])} /></div>
          </Card>
        )
      ) : waiting ? (
        <div className="mt-4 space-y-3"><Skeleton className="h-[92px] rounded-lg" /><Skeleton className="h-64 rounded-lg" /></div>
      ) : all.length === 0 ? (
        <Card pad={false} className="mt-4">
          <EmptyState icon={<Layers />} title={mode === 'order' ? 'No stone requirement on these orders yet' : 'No stone lines on the selected products'}
            description={mode === 'order' ? 'Add stone lines to the products in these orders first.' : 'Add stone lines on the product page first.'} />
        </Card>
      ) : (
        <>
          <Card pad={false} className="mt-4 grid grid-cols-2 overflow-hidden sm:grid-cols-3 lg:grid-cols-5 print:grid-cols-5" data-testid="summary">
            {kpis.map(k => (
              <div key={k.id} data-kpi={k.id} className="-mb-px -mr-px border-b border-r border-line px-4 py-3 last:col-span-2 sm:last:col-span-1">
                <p className="text-xs font-medium text-ink-3">{k.label}</p>
                <p className={cn('num text-[26px] font-semibold leading-9 tracking-tight', k.tone === 'danger' ? 'text-danger' : k.tone === 'warn' ? 'text-warn' : k.tone === 'ok' ? 'text-ok' : 'text-ink')}>{k.value}</p>
                <p className="truncate text-xs text-ink-3" title={k.sub}>{k.sub}</p>
              </div>
            ))}
          </Card>
          <div className="no-print mt-4 flex flex-wrap items-center gap-2">
            <Chip active={!onlyShort} onClick={() => q.set({ short: null })} count={sum.lines}>All lines</Chip>
            <Chip active={onlyShort} onClick={() => q.set({ short: '1' })} count={sum.short}>Only shortfalls</Chip>
            <span className="ml-auto hidden text-xs text-ink-3 lg:block">Shortfalls first. Sizes are matched in one format, so 1.2, 1.20 and 1.20X1.20 are the same round stone.</span>
          </div>
          <div className="mt-3 space-y-4">
            {SECTIONS.map(s => <ResultSection key={s} section={s} showWeight={mode === 'product'} costs={costs} total={all.filter(l => l.section === s).length} lines={shown.filter(l => l.section === s)} />)}
          </div>
        </>
      )}
    </Page>
  );
}
