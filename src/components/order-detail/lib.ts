// Pure helpers for the order detail page, the Add product drawer and the print summary.
import { STAGES, STAGE_INDEX, activeProducts, canonSize, fmtDate, goldColoursOf, isTempCode, lookupGaugeBySize, shouldBeClosed, stageMeta, stockKey,
  type GaugeEntry, type GoldWeights, type Order, type OrderProduct, type OrderStoneLine, type Product, type ProductLite, type ProductVersion, type Stage, type StockGroup, type StoneLine } from '@/lib/domain';

export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);
/** Gold colours are stored lower-case ("yellow"); some records carry "Yellow". Compare and show them the same way. */
export const goldColourList = (p: OrderProduct) => goldColoursOf(p).map(c => c.toLowerCase());
export const goldText = (p: OrderProduct) => [p.goldCarat, goldColourList(p).map(cap).join(' + ')].filter(Boolean).join(' · ');

/** A line from the old "new product" flow that was never completed in the catalogue. */
/** A new piece with no catalogue design yet: it carries a temporary T-number until a design is created for it. */
export const isTempLine = (p: OrderProduct) => !p.isVendorProduct && !p.productRef && isTempCode(p.productCode);
export const createDesignHref = (orderId: string, code: string) => `/products?new=1&fromOrder=${orderId}&productCode=${encodeURIComponent(code)}`;
export const isLegacyLine = (p: OrderProduct) => !p.isVendorProduct && !!p.isNewProduct && !p.productRef && !isTempCode(p.productCode);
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

export interface DiamondRow {
  key: string; shape: string; size: string; colour: string; totalPieces: number; refs: { code: string; pieces: number }[];
  /** Pieces for products that are not yet received: this is what stock still has to cover. */
  openPieces: number;
}

export function diamondSummary(lines: { product: OrderProduct; title: string }[]): DiamondRow[] {
  const map = new Map<string, DiamondRow>();
  for (const { product, title } of lines) {
    if (product.isCancelled) continue;
    for (const sl of product.stoneLines ?? []) {
      if (!sl.shape && !sl.size) continue;
      const key = stockKey(sl.shape, sl.size, sl.colour);
      let g = map.get(key);
      if (!g) { g = { key, shape: (sl.shape ?? '').toUpperCase().trim(), size: canonSize(sl.shape, sl.size), colour: (sl.colour ?? '').toUpperCase().trim() || 'WHITE', totalPieces: 0, openPieces: 0, refs: [] }; map.set(key, g); }
      const pcs = sl.totalPieces ?? 0;
      g.totalPieces += pcs;
      if (product.stage !== 'order_received') g.openPieces += pcs;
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

// ── Stock cover ───────────────────────────────────────────────────────────────
// Needed pieces against what the ledger says is in stock. A product that is already received needs nothing more,
// so its lines are left out of the cover (they still count in the totals).

export interface Cover { need: number; have: number; short: number; known: boolean }
export const coverOf = (need: number, key: string, stock: Map<string, StockGroup>): Cover => {
  const have = Math.max(0, stock.get(key)?.netPcs ?? 0);
  return { need, have, short: Math.max(0, need - have), known: stock.has(key) };
};
export const lineKey = (l: OrderStoneLine) => stockKey(l.shape, l.size, l.colour);
export const piecesOf = (l: OrderStoneLine, quantity: number) => l.totalPieces ?? (l.piecesPerUnit ?? 0) * (quantity || 1);
/** Pieces short across the order (each size counted once, however many products use it). */
export const orderShort = (rows: DiamondRow[], stock: Map<string, StockGroup>) =>
  rows.reduce((a, r) => { const c = coverOf(r.openPieces, r.key, stock); return c.short > 0 ? { pcs: a.pcs + c.short, sizes: a.sizes + 1 } : a; }, { pcs: 0, sizes: 0 });

// ── What the catalogue knows about a line ─────────────────────────────────────

export const CARAT_KEY: Record<string, keyof GoldWeights> = { '9kt': 'nineKt', '14kt': 'fourteenKt', '18kt': 'eighteenKt' };
const hasWeights = (gw?: GoldWeights) => !!gw && Object.values(gw).some(w => typeof w === 'number' && w > 0);
const signature = (rows: { shape?: string; size?: string; colour?: string; n?: number }[]) =>
  rows.filter(r => r.shape || r.size).map(r => `${stockKey(r.shape, r.size, r.colour)}=${r.n ?? ''}`).sort().join(';');
const catSig = (lines: StoneLine[] = []) => signature(lines.map(l => ({ shape: l.shape, size: l.size, colour: l.colour, n: l.count })));

export interface VersionMatch { label: string; version?: ProductVersion; custom: boolean }
/**
 * Which catalogue version a line was filled from. The order does not store this, so it is worked out by comparing
 * the line's stones (per piece) with the base design and each saved version. No match = the stones were changed for this order.
 */
export function matchVersion(p: OrderProduct, full?: Product): VersionMatch | null {
  if (!full || p.isVendorProduct) return null;
  const mine = signature((p.stoneLines ?? []).map(l => ({ shape: l.shape, size: l.size, colour: l.colour, n: l.piecesPerUnit })));
  const versions = [...(full.versions ?? [])].sort((a, b) => b.versionNumber - a.versionNumber);
  const v = versions.find(x => catSig(x.stoneLines) === mine);
  if (v && catSig(full.stoneLines) !== mine) return { label: `V${v.versionNumber}${v.name ? ` · ${v.name}` : ''}`, version: v, custom: false };
  if (catSig(full.stoneLines) === mine) return { label: versions.length ? 'V1 · Base design' : 'Base design', custom: false };
  if (v) return { label: `V${v.versionNumber}${v.name ? ` · ${v.name}` : ''}`, version: v, custom: false };
  return { label: 'Stones changed for this order', custom: true };
}

export interface LineFacts {
  version: VersionMatch | null;
  /** Gold for one piece at the line's carat, when the catalogue has it. */
  goldEach?: number; goldTotal?: number;
  /** Weights the catalogue does have, for when the chosen carat is missing. */
  otherWeights: { carat: string; grams: number }[];
  stonePcs: number; stoneCt?: number; ctIsEstimate: boolean;
  size?: string | null;
}
/** Gold and stone weight of a line, from the catalogue (and the gauge for stones the catalogue has no weight for). */
export function lineFacts(p: OrderProduct, lite?: ProductLite, full?: Product, gauge?: GaugeEntry[]): LineFacts {
  const version = matchVersion(p, full);
  const weights = hasWeights(version?.version?.goldWeights) ? version!.version!.goldWeights : (full?.goldWeights ?? lite?.goldWeights);
  const each = p.goldCarat ? weights?.[CARAT_KEY[p.goldCarat]] : undefined;
  const goldEach = typeof each === 'number' && each > 0 ? each : undefined;
  const otherWeights = Object.entries(CARAT_KEY).map(([carat, k]) => ({ carat, grams: weights?.[k] ?? 0 })).filter(w => w.grams > 0 && w.carat !== p.goldCarat);
  // Weight per stone: the catalogue line for the same stone when it has a weight, else the gauge.
  const perStone = new Map<string, number>();
  for (const l of version?.version?.stoneLines ?? full?.stoneLines ?? []) if (l.count && l.totalWeight) perStone.set(stockKey(l.shape, l.size, l.colour), l.totalWeight / l.count);
  let stonePcs = 0, ct = 0, missing = false, estimate = false;
  for (const l of p.stoneLines ?? []) {
    const pcs = piecesOf(l, p.quantity); if (!pcs) continue;
    stonePcs += pcs;
    let w = perStone.get(lineKey(l));
    if (w == null) { const hit = lookupGaugeBySize(gauge, l.shape, l.size); if (hit) { w = hit.caratPerStone; estimate = true; } }
    if (w == null) missing = true; else ct += pcs * w;
  }
  return { version, goldEach, goldTotal: goldEach != null ? +(goldEach * (p.quantity || 1)).toFixed(3) : undefined, otherWeights,
    stonePcs, stoneCt: stonePcs > 0 && !missing ? +ct.toFixed(3) : undefined, ctIsEstimate: estimate, size: version?.version?.size || lite?.size };
}

/** Totals for the header: live products only. */
export function orderTotals(order: Pick<Order, 'products'>, facts: (LineFacts | undefined)[]) {
  let products = 0, pieces = 0, stonePcs = 0, stoneCt = 0, ctKnown = true, gold = 0, goldKnown = 0;
  order.products.forEach((p, i) => {
    if (p.isCancelled) return;
    const f = facts[i];
    products++; pieces += p.quantity || 1;
    stonePcs += f?.stonePcs ?? (p.stoneLines ?? []).reduce((n, l) => n + piecesOf(l, p.quantity), 0);
    if (f?.stonePcs) { if (f.stoneCt != null) stoneCt += f.stoneCt; else ctKnown = false; }
    if (f?.goldTotal != null) { gold += f.goldTotal; goldKnown++; }
  });
  return { products, pieces, stonePcs, stoneCt: stonePcs > 0 && ctKnown ? +stoneCt.toFixed(3) : undefined, gold: goldKnown ? +gold.toFixed(3) : undefined, goldKnown, cancelled: order.products.length - products };
}
