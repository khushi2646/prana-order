'use client';
import { Suspense, use, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Printer } from 'lucide-react';
import { ApiError, useOrder, useProducts, useProductsFull } from '@/lib/client';
import { canonSize, fmtDate, fmtINR, imageUrl, isOrderClosed, plural, stageMeta, type OrderProduct } from '@/lib/domain';
import { Button, Checkbox } from '@/components/kit';
import { cap, diamondSummary, goldColourList, lineImage, lineTitle, liteFor } from '@/components/order-detail/lib';

export default function OrderPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense fallback={<Note>Loading…</Note>}><Summary id={id} /></Suspense>;
}

function Note({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center bg-white text-sm text-ink-3">{children}</div>;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0"><dt className="eyebrow">{label}</dt><dd className="mt-0.5 break-words text-sm font-medium text-ink">{children}</dd></div>;
}

function Summary({ id }: { id: string }) {
  const search = useSearchParams();
  const { data: order, error, isLoading } = useOrder(id);
  const catalogue = useProducts();
  const refs = useMemo(() => (order?.products ?? []).map(p => (p.productRef ? String(p.productRef) : null)), [order?.products]);
  const { byId: fullById } = useProductsFull(refs);
  // Customer contact and pricing stay off the sheet unless asked for: it is usually handed to the workshop.
  const [withCustomer, setWithCustomer] = useState(search.get('customer') === '1');

  const linesParam = search.get('lines'), codesParam = search.get('products');
  const shown = useMemo(() => {
    const all = (order?.products ?? []).map((product, index) => ({ product, index }));
    if (linesParam != null) { const want = new Set(linesParam.split(',').map(n => parseInt(n, 10))); return all.filter(x => want.has(x.index)); }
    if (codesParam) { const want = new Set(codesParam.split(',')); return all.filter(x => want.has(x.product.productCode)); } // links made by the old screen
    return all.filter(x => !x.product.isCancelled);
  }, [order?.products, linesParam, codesParam]);

  if (!order) {
    if (isLoading || !error) return <Note>Loading…</Note>;
    return <Note>{error instanceof ApiError && error.status < 500 ? 'This order does not exist.' : 'The order could not be loaded. Reload the page to try again.'}</Note>;
  }

  const titleOf = (p: OrderProduct) => lineTitle(p, liteFor(p, catalogue));
  const hiddenCancelled = linesParam == null && !codesParam ? order.products.filter(p => p.isCancelled).length : 0;
  const summary = diamondSummary(shown.map(x => ({ product: x.product, title: titleOf(x.product) })));
  const totalPcs = summary.reduce((n, r) => n + r.totalPieces, 0);
  const th = 'border-b border-line-strong px-2 py-1.5 text-left text-2xs font-semibold uppercase tracking-[0.06em] text-ink-3';
  const td = 'border-b border-line px-2 py-1.5 align-top';

  return (
    <div className="print-sheet mx-auto min-h-screen max-w-[210mm] bg-white px-5 py-6 text-ink sm:px-8">
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print {
          html, body { background: #fff !important; }
          .print-sheet { max-width: none !important; padding: 0 !important; min-height: 0 !important; }
          .print-block { break-inside: avoid; page-break-inside: avoid; }
          img { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <div className="no-print mb-5 flex flex-wrap items-center gap-3 rounded-lg bg-sunken px-3 py-2">
        <Link href={`/orders/${order._id}`} className="inline-flex items-center gap-1 text-sm font-medium text-ink-2 hover:text-ink"><ArrowLeft className="h-4 w-4" />Back to order</Link>
        <Checkbox className="ml-auto !text-sm" checked={withCustomer} onChange={setWithCustomer} label="Show customer and pricing" />
        <Button variant="primary" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>Print</Button>
      </div>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header className="flex items-end justify-between gap-4 border-b-2 border-ink pb-3">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/prana_logo_dark.png" alt="Prana" className="mb-2 h-14 w-auto" />
          <p className="eyebrow">Order summary</p>
        </div>
        <div className="text-right">
          <p className="code text-[26px] font-semibold leading-8 text-ink">{order.orderId}</p>
          <p className="mt-0.5 flex items-center justify-end gap-2 text-sm text-ink-2">
            {order.isUrgent && <span className="rounded border border-danger px-1.5 text-2xs font-bold uppercase tracking-wider text-danger">Urgent</span>}
            {isOrderClosed(order) && <span className="rounded border border-ok px-1.5 text-2xs font-bold uppercase tracking-wider text-ok">Closed</span>}
            <span>{order.orderType === 'customer' ? 'Customer order' : 'Stock order'}</span>
          </p>
        </div>
      </header>

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        <Fact label="Delivery date">{order.deliveryDate ? fmtDate(order.deliveryDate) : 'Not set'}</Fact>
        <Fact label="Products">{plural(shown.length, 'product')}{shown.length !== order.products.length ? ` of ${order.products.length}` : ''}</Fact>
        <Fact label="Ordered on">{fmtDate(order.createdAt)}</Fact>
        <Fact label="Printed on">{fmtDate(new Date())}</Fact>
        {withCustomer && <>
          <Fact label="Customer">{order.customerName}</Fact>
          <Fact label="Phone">{order.phoneNumber || '—'}</Fact>
          <Fact label="Gold rate">{order.goldRate?.isFixed ? `Fixed · ${order.goldRate.fixedRate != null ? `${fmtINR(order.goldRate.fixedRate)}/g` : 'rate not entered'}` : 'Not fixed'}</Fact>
          <Fact label="Target budget">{order.targetBudget != null ? fmtINR(order.targetBudget) : '—'}</Fact>
        </>}
        {order.remarks && <div className="col-span-2 sm:col-span-4"><Fact label="Order remarks">{order.remarks}</Fact></div>}
      </dl>

      {/* ── Products ───────────────────────────────────────────────────────── */}
      <h2 className="mb-1 mt-6 text-md font-semibold text-ink">Products</h2>
      {shown.length === 0 ? <p className="text-sm text-ink-3">No products to show.</p> : (
        <div className="border-t border-line-strong">
          {shown.map(({ product: p, index }, n) => {
            const lite = liteFor(p, catalogue);
            const full = p.productRef ? fullById.get(String(p.productRef)) : undefined;
            const img = imageUrl(lineImage(p, lite), 480);
            const colours = goldColourList(p).map(cap).join(' + ');
            const lines = p.stoneLines ?? [];
            return (
              <section key={index} className="print-block flex gap-3 border-b border-line-strong py-3 sm:gap-4">
                <span className="num w-5 shrink-0 pt-0.5 text-sm text-ink-3">{n + 1}</span>
                <div className="flex h-20 w-20 shrink-0 sm:h-28 sm:w-28 print:h-28 print:w-28 items-center justify-center overflow-hidden rounded-md border border-line bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {img ? <img src={img} alt="" referrerPolicy="no-referrer" className="h-full w-full object-contain" /> : <span className="text-2xs text-ink-3">No image</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className={p.isVendorProduct ? 'text-md font-semibold text-ink' : 'code text-md font-semibold text-ink'}>{p.isVendorProduct ? p.vendorDescription || p.productCode : titleOf(p)}</span>
                    {p.isVendorProduct && <span className="rounded border border-line-strong px-1.5 text-2xs font-semibold uppercase tracking-wider text-ink-2">Vendor</span>}
                    {p.isVendorProduct && p.vendorDesignCode && <span className="code text-sm text-ink-2">{p.vendorDesignCode}</span>}
                    {!p.isVendorProduct && <span className="text-sm text-ink-3">{[lite?.category, lite?.style, lite?.size].filter(Boolean).join(' · ')}</span>}
                    {p.isCancelled && <span className="rounded border border-line-strong px-1.5 text-2xs font-semibold uppercase tracking-wider text-ink-3">Cancelled</span>}
                  </p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                    <Fact label="Quantity"><span className="num">{p.quantity}</span></Fact>
                    <Fact label="Gold carat">{p.goldCarat || '—'}</Fact>
                    <Fact label="Gold colours">{colours || '—'}</Fact>
                    <Fact label="Stage">{stageMeta(p.stage).short}</Fact>
                    {p.findings && <Fact label="Findings">{p.findings}</Fact>}
                    {!p.isVendorProduct && full?.rhodiumInstruction && <div className="col-span-2"><Fact label="Rhodium instructions">{full.rhodiumInstruction}</Fact></div>}
                    {p.remarks && <div className="col-span-2"><Fact label="Remarks">{p.remarks}</Fact></div>}
                  </dl>
                  {lines.length > 0 && (
                    <table className="mt-2 w-full border-collapse text-xs">
                      <thead><tr><th className={th}>Shape</th><th className={th}>Size</th><th className={th}>Colour</th><th className={`${th} !text-right`}>Per piece</th><th className={`${th} !text-right`}>Total</th></tr></thead>
                      <tbody>
                        {lines.map((l, i) => (
                          <tr key={i}>
                            <td className={td}>{(l.shape ?? '').toUpperCase() || '—'}</td><td className={`${td} num`}>{l.size ? canonSize(l.shape, l.size) : '—'}</td><td className={td}>{(l.colour ?? '').toUpperCase() || 'WHITE'}</td>
                            <td className={`${td} num text-right`}>{l.piecesPerUnit ?? '—'}</td><td className={`${td} num text-right font-semibold`}>{l.totalPieces ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {hiddenCancelled > 0 && <p className="mt-1.5 text-xs text-ink-3">{plural(hiddenCancelled, 'cancelled product')} not shown.</p>}

      {/* ── Diamond summary ────────────────────────────────────────────────── */}
      {summary.length > 0 && (
        <section className="print-block">
          <h2 className="mb-1 mt-6 text-md font-semibold text-ink">Diamond summary</h2>
          <table className="w-full border-collapse border-t border-line-strong text-sm">
            <thead><tr><th className={th}>Shape</th><th className={th}>Size</th><th className={th}>Colour</th><th className={`${th} !text-right`}>Total pcs</th><th className={th}>Used in</th></tr></thead>
            <tbody>
              {summary.map(r => (
                <tr key={r.key}>
                  <td className={`${td} font-medium`}>{r.shape || '—'}</td><td className={`${td} num`}>{r.size || '—'}</td><td className={td}>{r.colour || '—'}</td>
                  <td className={`${td} num text-right font-semibold`}>{r.totalPieces}</td>
                  <td className={`${td} text-xs text-ink-2`}>{r.refs.map(x => `${x.code} (${x.pieces} pcs)`).join(', ') || '—'}</td>
                </tr>
              ))}
              <tr><td colSpan={3} className="px-2 py-1.5 text-xs text-ink-3">Total</td><td className="num px-2 py-1.5 text-right font-semibold">{totalPcs}</td><td /></tr>
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
