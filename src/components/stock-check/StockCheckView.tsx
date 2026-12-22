'use client';
import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardList, Download, Layers, PackageSearch, Printer, X } from 'lucide-react';
import { useLedger, useOrders, useProducts, useProductsFull } from '@/lib/client';
import { activeProducts, daysFromToday, fmtDate, fmtDateShort, fmtNum, isOrderClosed, plural, todayInput, type Order, type ProductLite } from '@/lib/domain';
import { Button, Card, Chip, Combobox, EmptyState, ErrorNote, Page, Segmented, Skeleton, Stat, toast, type ComboOption } from '@/components/ui';
import { useQuery } from '@/components/ledger/url';
import { exportStockCheck } from './export';
import { SECTIONS, checkOrders, checkProducts, sortLines, summarise } from './logic';
import { ResultSection } from './Results';

type Mode = 'order' | 'product';
const ids = (v: string) => [...new Set(v.split(',').map(s => s.trim()).filter(Boolean))];

function Picked({ label, sub, onRemove }: { label: string; sub?: string; onRemove: () => void }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-brand-soft pl-2.5 pr-1 text-sm text-brand">
      <span className="code font-semibold">{label}</span>
      {sub && <span className="max-w-[140px] truncate text-xs text-ink-2">{sub}</span>}
      <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="no-print flex h-5 w-5 items-center justify-center rounded-full hover:bg-brand/15"><X className="h-3 w-3" /></button>
    </span>
  );
}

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
  const [pick, setPick] = useState('');
  const [exporting, setExporting] = useState(false);

  const selectedOrders = useMemo(() => orderIds.map(id => orders?.find(o => o._id === id)).filter((o): o is Order => !!o), [orderIds, orders]);
  const selectedProducts = useMemo(() => productIds.map(id => liteById.get(id)).filter((p): p is ProductLite => !!p), [productIds, liteById]);

  // Full catalogue products: the stone lines to check (By product) or the stone types of the ordered designs (By order).
  const needIds = useMemo(() => (mode === 'product' ? productIds : selectedOrders.flatMap(o => activeProducts(o.products).map(p => p.productRef))), [mode, productIds, selectedOrders]);
  const full = useProductsFull(needIds);

  const orderOptions = useMemo<ComboOption[]>(() => {
    const taken = new Set(orderIds);
    const rank = (o: Order) => (isOrderClosed(o) ? 1 : 0);
    return [...(orders ?? [])].filter(o => !taken.has(o._id))
      .sort((a, b) => rank(a) - rank(b) || (daysFromToday(a.deliveryDate) ?? 9999) - (daysFromToday(b.deliveryDate) ?? 9999) || b.orderId.localeCompare(a.orderId))
      .map(o => ({ value: o._id, label: `${o.orderId} · ${o.customerName}`, keywords: activeProducts(o.products).map(p => p.productCode).join(' '),
        hint: isOrderClosed(o) ? 'Closed' : o.deliveryDate ? `Due ${fmtDateShort(o.deliveryDate)}` : 'No due date' }));
  }, [orders, orderIds]);
  const productOptions = useMemo<ComboOption[]>(() => {
    const taken = new Set(productIds);
    return (catalogue ?? []).filter(p => !taken.has(p._id)).map(p => ({ value: p._id, label: p.designNumber, hint: [p.category, p.style].filter(Boolean).join(' · '), keywords: `${p.category ?? ''} ${p.style ?? ''} ${p.queueCode ?? ''}` }));
  }, [catalogue, productIds]);

  const setOrders = (list: string[]) => q.set({ mode: 'order', order: list.join(',') });
  const setProducts = (list: string[]) => q.set({ mode: 'product', products: list.join(',') });

  const count = mode === 'order' ? selectedOrders.length : productIds.length;
  const waiting = count > 0 && ((ledgerLoading && !ledger) || (needIds.some(Boolean) && full.isLoading && !full.data));
  const all = useMemo(() => {
    if (!ledger || count === 0) return [];
    if (mode === 'order') return sortLines(checkOrders(selectedOrders, full.byId, stock, stockList));
    return sortLines(checkProducts(productIds.map(id => full.byId.get(id)).filter(p => !!p), stock, stockList));
  }, [ledger, count, mode, selectedOrders, productIds, full.byId, stock, stockList]);
  const sum = useMemo(() => summarise(all), [all]);
  const shown = onlyShort ? all.filter(l => l.shortfall > 0) : all;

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

  const loadingLists = mode === 'order' ? ordersLoading && !orders : catalogueLoading && !catalogue;
  const missing = mode === 'order' ? orderIds.length - selectedOrders.length : productIds.length - selectedProducts.length;

  return (
    <Page title="Stock check" subtitle="What an order or a design needs, against the diamond ledger"
      actions={all.length > 0 && <span className="no-print flex gap-2">
        <Button icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>Print</Button>
        <Button variant="primary" icon={<Download className="h-4 w-4" />} loading={exporting} disabled={shown.length === 0} onClick={() => void runExport()}>{onlyShort ? 'Export shortfalls' : 'Export Excel'}</Button>
      </span>}>
      <Card className="no-print">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented<Mode> value={mode} onChange={m => q.set({ mode: m }, { push: true })}
            options={[{ value: 'order', label: 'By order', icon: <ClipboardList /> }, { value: 'product', label: 'By product', icon: <Layers /> }]} />
          <div className="min-w-[240px] max-w-md flex-1">
            {mode === 'order'
              ? <Combobox key="order" autoFocus={count === 0} value={pick} allowCustom={false} options={orderOptions} disabled={loadingLists}
                  placeholder={loadingLists ? 'Loading orders…' : 'Add an order — id, customer or design…'} emptyText="No order matches"
                  onChange={v => { if (v) { setOrders([...orderIds, v]); setPick(''); } }} />
              : <Combobox key="product" autoFocus={count === 0} value={pick} allowCustom={false} options={productOptions} disabled={loadingLists}
                  placeholder={loadingLists ? 'Loading catalogue…' : 'Add a product — design number, category or style…'} emptyText="No product matches"
                  onChange={v => { if (v) { setProducts([...productIds, v]); setPick(''); } }} />}
          </div>
        </div>
        {count > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {mode === 'order'
              ? selectedOrders.map(o => <Picked key={o._id} label={o.orderId} sub={o.customerName} onRemove={() => setOrders(orderIds.filter(id => id !== o._id))} />)
              : selectedProducts.map(p => <Picked key={p._id} label={p.designNumber} sub={p.category} onRemove={() => setProducts(productIds.filter(id => id !== p._id))} />)}
            {count > 1 && <Button size="sm" variant="ghost" onClick={() => (mode === 'order' ? setOrders([]) : setProducts([]))}>Clear all</Button>}
          </div>
        )}
        {missing > 0 && !loadingLists && <p className="mt-2 text-xs text-warn">{plural(missing, mode === 'order' ? 'order' : 'product')} in this link could not be found.</p>}
      </Card>

      {count > 0 && <p className="mb-3 hidden text-sm text-ink-2 print:block">{what} · {fmtDate(new Date())}{onlyShort ? ' · shortfalls only' : ''}</p>}
      {ledgerError && !ledger && <ErrorNote className="mt-4" onRetry={() => void reloadLedger()}>The diamond ledger could not be loaded.</ErrorNote>}
      {ordersError && !orders && mode === 'order' && <ErrorNote className="mt-4">Orders could not be loaded.</ErrorNote>}
      {full.error && !full.data && count > 0 && <ErrorNote className="mt-4" onRetry={() => void full.mutate()}>{mode === 'product' ? 'The stone lines of these products could not be loaded.' : 'Stone types could not be looked up, so lines are split by colour only.'}</ErrorNote>}

      {count === 0 ? (
        <Card className="mt-4" pad={false}>
          <EmptyState icon={<PackageSearch />} title={mode === 'order' ? 'Pick an order to check' : 'Pick one or more products'}
            description={mode === 'order' ? 'Open orders are listed first. Add several orders to see their combined requirement.' : 'Add several designs to see what one piece of each needs in total.'} />
        </Card>
      ) : waiting ? (
        <div className="mt-4 space-y-3"><Skeleton className="h-[92px] rounded-lg" /><Skeleton className="h-64 rounded-lg" /></div>
      ) : all.length === 0 ? (
        <Card className="mt-4" pad={false}>
          <EmptyState icon={<PackageSearch />} title={mode === 'order' ? 'No diamond requirement on these orders yet' : 'No stone lines on the selected products'}
            description={mode === 'order' ? 'Add stone lines to the products in these orders first.' : 'Add stone lines on the product page first.'} />
        </Card>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Stone lines" value={fmtNum(sum.lines)} sub={mode === 'order' ? `Across ${plural(selectedOrders.length, 'order')}` : `Across ${plural(count, 'product')}`} icon={<Layers />} tone="brand" />
            <Stat label="Fully in stock" value={fmtNum(sum.ok)} sub={sum.short === 0 ? 'Everything needed is in stock' : `of ${sum.lines}`} icon={<CheckCircle2 />} tone="ok" />
            <Stat label="Short" value={fmtNum(sum.short)} sub={sum.short ? 'Lines without enough stock' : 'Nothing is short'} icon={<AlertTriangle />} tone={sum.short ? 'danger' : 'ok'} />
            <Stat label="Shortfall" value={<>{fmtNum(sum.shortPcs)} <span className="text-sm font-normal text-ink-3">pcs</span></>} sub="Pieces still to buy" icon={<PackageSearch />} tone={sum.shortPcs ? 'danger' : 'ok'} />
          </div>
          <div className="no-print mt-4 flex flex-wrap items-center gap-2">
            <Chip active={!onlyShort} onClick={() => q.set({ short: null })} count={sum.lines}>All lines</Chip>
            <Chip active={onlyShort} onClick={() => q.set({ short: '1' })} count={sum.short}>Only shortfalls</Chip>
            <span className="ml-auto text-xs text-ink-3">Shortfalls are listed first. Sizes are matched in one format, so 1.2, 1.20 and 1.20X1.20 are the same round stone.</span>
          </div>
          <div className="mt-3 space-y-4">
            {SECTIONS.map(s => <ResultSection key={s} section={s} showWeight={mode === 'product'} total={all.filter(l => l.section === s).length} lines={shown.filter(l => l.section === s)} />)}
          </div>
        </>
      )}
    </Page>
  );
}
