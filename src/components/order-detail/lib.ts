// Pure helpers for the order detail page, the Add product drawer and the print summary.
import { STAGES, STAGE_INDEX, activeProducts, canonSize, fmtDate, goldColoursOf, shouldBeClosed, stageMeta, stockKey,
  type Order, type OrderProduct, type OrderStoneLine, type ProductLite, type Stage } from '@/lib/domain';

export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);
/** Gold colours are stored lower-case ("yellow"); some records carry "Yellow". Compare and show them the same way. */
export const goldColourList = (p: OrderProduct) => goldColoursOf(p).map(c => c.toLowerCase());
export const goldText = (p: OrderProduct) => [p.goldCarat, goldColourList(p).map(cap).join(' + ')].filter(Boolean).join(' · ');

/** A line from the old "new product" flow that was never completed in the catalogue. */
export const isLegacyLine = (p: OrderProduct) => !p.isVendorProduct && !!p.isNewProduct && !p.productRef;
export const completeDetailsHref = (orderId: string, code: string) => `/products/new?fromOrder=${orderId}&productCode=${encodeURIComponent(code)}`;

type Lookup = { byId: Map<string, ProductLite>; byCode: Map<string, ProductLite> };
/** Catalogue row for an order line (by link first, then by code). Vendor pieces have none. */
export function liteFor(p: OrderProduct, { byId, byCode }: Lookup): ProductLite | undefined {
  if (p.isVendorProduct) return undefined;
  return (p.productRef ? byId.get(String(p.productRef)) : undefined) ?? byCode.get(p.productCode);
}
/** Short name of a line: the catalogue design number, or the vendor design code / description. */
export function lineTitle(p: OrderProduct, lite?: ProductLite): string {
  if (p.isVendorProduct) return p.vendorDesignCode || (p.vendorDescription ? clip(p.vendorDescription, 40) : 'Vendor piece');
  return lite?.designNumber || p.productCode;
}
export const lineImage = (p: OrderProduct, lite?: ProductLite) => (p.isVendorProduct ? p.vendorReferenceImageUrl : lite?.cadImageUrl || lite?.referenceImageUrl) || '';
export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

// ── Diamond summary ───────────────────────────────────────────────────────────
// Same rules as before (every stone line with a shape or a size, summed on its saved total pieces), except that
// lines are matched on the canonical size ("1.2" and "1.20" are one row) and cancelled products are left out.

export interface DiamondRow { key: string; shape: string; size: string; colour: string; totalPieces: number; refs: { code: string; pieces: number }[] }

export function diamondSummary(lines: { product: OrderProduct; title: string }[]): DiamondRow[] {
  const map = new Map<string, DiamondRow>();
  for (const { product, title } of lines) {
    if (product.isCancelled) continue;
    for (const sl of product.stoneLines ?? []) {
      if (!sl.shape && !sl.size) continue;
      const key = stockKey(sl.shape, sl.size, sl.colour);
      let g = map.get(key);
      if (!g) { g = { key, shape: (sl.shape ?? '').toUpperCase().trim(), size: canonSize(sl.shape, sl.size), colour: (sl.colour ?? '').toUpperCase().trim() || 'WHITE', totalPieces: 0, refs: [] }; map.set(key, g); }
      const pcs = sl.totalPieces ?? 0;
      g.totalPieces += pcs;
      if (pcs > 0) g.refs.push({ code: title, pieces: pcs });
    }
  }
  return [...map.values()];
}

// ── Local (optimistic) changes ────────────────────────────────────────────────

const withTotals = (lines: OrderStoneLine[] | undefined, quantity: number) =>
  (lines ?? []).map(sl => (sl.piecesPerUnit != null ? { ...sl, totalPieces: sl.piecesPerUnit * quantity } : sl));

/** What a line looks like after a patch — mirrors the server (totals follow quantity). */
export function applyLinePatch(p: OrderProduct, patch: Partial<OrderProduct>): OrderProduct {
  const next = { ...p, ...patch };
  if ('quantity' in patch || 'stoneLines' in patch) next.stoneLines = withTotals(next.stoneLines, next.quantity);
  return next;
}
/** The order with new products and the open/closed status the server will give it. */
export function withProducts(order: Order, products: OrderProduct[]): Order {
  const closed = shouldBeClosed(products);
  const was = order.status === 'closed';
  return { ...order, products, status: closed ? 'closed' : 'open', closedAt: closed ? (was && order.closedAt ? order.closedAt : new Date().toISOString()) : null, updatedAt: new Date().toISOString() };
}
export const nextStage = (s: Stage): Stage | null => STAGES[(STAGE_INDEX[s] ?? 0) + 1]?.value ?? null;

/** Products per stage, for the progress card. */
export function stageCounts(order: Pick<Order, 'products'>) {
  const live = activeProducts(order.products);
  return STAGES.map(s => ({ ...s, count: live.filter(p => (p.stage ?? 'cad') === s.value).length }));
}

// ── Status message for the customer ───────────────────────────────────────────

export function statusMessage(order: Order, titleOf: (p: OrderProduct) => string): string {
  const live = activeProducts(order.products);
  const name = order.orderType === 'customer' ? order.customerName.trim().split(/\s+/)[0] : '';
  const rows = live.map(p => `• ${titleOf(p)}${p.quantity > 1 ? ` × ${p.quantity}` : ''} — ${stageMeta(p.stage).label}`);
  return [
    `Hello${name ? ` ${name}` : ''}, here is an update on your order ${order.orderId}:`,
    ...(rows.length ? rows : ['• No products on this order yet']),
    order.deliveryDate ? `Expected delivery: ${fmtDate(order.deliveryDate)}` : 'Delivery date: to be confirmed',
  ].join('\n');
}

export const QUICK_DATES: { label: string; days: number }[] = [
  { label: 'Today', days: 0 }, { label: '+1 week', days: 7 }, { label: '+2 weeks', days: 14 }, { label: '+1 month', days: 30 },
];
