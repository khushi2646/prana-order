// Stock check maths. Pure functions: requirement lines from products or orders, matched against ledger stock.
// Every match goes through stockKey (shape + canonical size + colour) — never raw size text.
import { activeProducts, canonSize, lookupGaugeBySize, parseSize, stockKey, type GaugeEntry, type Order, type Product, type StockGroup, type StoneLine } from '@/lib/domain';

export type Section = 'diamond' | 'coloured';
export const SECTION_TITLE: Record<Section, string> = { diamond: 'Diamonds', coloured: 'Coloured stones and coloured diamonds' };
export const SECTIONS: Section[] = ['diamond', 'coloured'];

/** `orderKey` / `productId` are database ids, used only for links on screen (the export keeps the readable codes). */
export interface CheckRef { orderId?: string; orderKey?: string; productCode: string; productId?: string; pieces: number }
export interface Substitute { size: string; available: number }
export interface CheckLine {
  key: string; section: Section;
  shape: string; size: string; colour: string;
  required: number;
  /** Carat weight from the catalogue stone lines (By product only). */
  weight: number;
  available: number; shortfall: number;
  substitutes: Substitute[];
  refs: CheckRef[];
}

const up = (s?: string | null) => (s || '').toUpperCase().trim();

/** Stone type decides the section; lines with no stone type fall back to colour (white = diamonds). */
export function sectionOf(stoneType: string | undefined | null, colour: string | undefined | null): Section {
  if (stoneType) return stoneType === 'Diamond' ? 'diamond' : 'coloured';
  return (up(colour) || 'WHITE') === 'WHITE' ? 'diamond' : 'coloured';
}

/** Other sizes of the same shape and colour that are in stock, smallest first (shown when a line is short). */
export function substitutesFor(stockList: StockGroup[], shape: string, size: string, colour: string): Substitute[] {
  return stockList
    .filter(g => g.shape === shape && g.colour === colour && g.size !== size && g.netPcs > 0)
    .map(g => ({ size: g.size, available: g.netPcs }))
    .sort((a, b) => (parseSize(a.size).L ?? 0) - (parseSize(b.size).L ?? 0));
}

type Draft = Omit<CheckLine, 'available' | 'shortfall' | 'substitutes'>;

function finish(groups: Map<string, Draft>, stock: Map<string, StockGroup>, stockList: StockGroup[]): CheckLine[] {
  return [...groups.values()].map(g => {
    const available = stock.get(g.key)?.netPcs ?? 0;
    const shortfall = Math.max(0, g.required - available);
    return { ...g, weight: +g.weight.toFixed(3), available, shortfall, substitutes: shortfall > 0 ? substitutesFor(stockList, g.shape, g.size, g.colour) : [] };
  });
}

function draft(groups: Map<string, Draft>, shape: string | undefined, size: string | undefined, colour: string | undefined, section: () => Section): Draft {
  const key = stockKey(shape, size, colour);
  let g = groups.get(key);
  if (!g) { g = { key, section: section(), shape: up(shape), size: canonSize(shape, size), colour: up(colour) || 'WHITE', required: 0, weight: 0, refs: [] }; groups.set(key, g); }
  return g;
}

/** By product: every stone line that has a shape, one piece of each selected product, combined per stone. */
export function checkProducts(products: Product[], stock: Map<string, StockGroup>, stockList: StockGroup[]): CheckLine[] {
  const groups = new Map<string, Draft>();
  for (const p of products) {
    for (const l of p.stoneLines ?? []) {
      if (!l.shape) continue;
      const g = draft(groups, l.shape, l.size, l.colour, () => sectionOf(l.stoneType, l.colour));
      const pcs = l.count || 0;
      g.required += pcs;
      g.weight += l.totalWeight || 0;
      if (pcs > 0) g.refs.push({ productCode: p.designNumber, productId: p._id, pieces: pcs });
    }
  }
  return finish(groups, stock, stockList);
}

/** Stone type of an order stone line, looked up on its catalogue product (current design first, then versions). */
function stoneTypeFromProduct(product: Product | undefined, key: string): string | undefined {
  if (!product) return undefined;
  const find = (lines?: StoneLine[]) => lines?.find(l => l.stoneType && stockKey(l.shape, l.size, l.colour) === key)?.stoneType;
  const own = find(product.stoneLines);
  if (own) return own;
  for (const v of product.versions ?? []) { const t = find(v.stoneLines); if (t) return t; }
  return undefined;
}

/** By order: total pieces of every stone line on the live (not cancelled) products of the chosen orders, combined per stone. */
export function checkOrders(orders: Order[], productsById: Map<string, Product>, stock: Map<string, StockGroup>, stockList: StockGroup[]): CheckLine[] {
  const groups = new Map<string, Draft>();
  for (const o of orders) {
    for (const p of activeProducts(o.products)) {
      for (const l of p.stoneLines ?? []) {
        if (!l.shape && !l.size) continue;
        const key = stockKey(l.shape, l.size, l.colour);
        const g = draft(groups, l.shape, l.size, l.colour, () => sectionOf(stoneTypeFromProduct(p.productRef ? productsById.get(p.productRef) : undefined, key), l.colour));
        const pcs = l.totalPieces ?? 0;
        g.required += pcs;
        if (pcs > 0) g.refs.push({ orderId: o.orderId, orderKey: o._id, productCode: p.productCode, productId: p.productRef || undefined, pieces: pcs });
      }
    }
  }
  return finish(groups, stock, stockList);
}

/** Shortfalls first (biggest first), then by shape and size. */
export function sortLines(lines: CheckLine[]): CheckLine[] {
  return [...lines].sort((a, b) => (b.shortfall > 0 ? 1 : 0) - (a.shortfall > 0 ? 1 : 0) || b.shortfall - a.shortfall
    || a.shape.localeCompare(b.shape) || (parseSize(a.size).L ?? 0) - (parseSize(b.size).L ?? 0) || a.size.localeCompare(b.size) || a.colour.localeCompare(b.colour));
}

export const refText = (r: CheckRef) => `${r.orderId ? `${r.orderId} · ` : ''}${r.productCode} (${r.pieces} pcs)`;

export function summarise(lines: CheckLine[]) {
  const short = lines.filter(l => l.shortfall > 0);
  return { lines: lines.length, ok: lines.length - short.length, short: short.length, shortPcs: short.reduce((n, l) => n + l.shortfall, 0) };
}

// ── What the shortfall costs, and the list to send to a supplier ──────────────

export interface LineCost {
  /** Carats still to buy (shortfall × gauge carat per stone); null when the size is not in the gauge. */
  carats: number | null;
  /** Rupees still to spend (carats × gauge average rate); null when the gauge has no rate for it. */
  cost: number | null;
  /** The gauge has no row for this exact size, so the nearest size was used. */
  nearest: string | null;
}

/**
 * Gauge rates are diamond rates, so only the Diamonds section is priced. Carats are worked out for both sections
 * when the shape and size are in the gauge.
 */
export function costOf(line: CheckLine, gauge: GaugeEntry[] | undefined): LineCost {
  if (line.shortfall <= 0) return { carats: 0, cost: 0, nearest: null };
  const hit = lookupGaugeBySize(gauge, line.shape, line.size);
  if (!hit) return { carats: null, cost: null, nearest: null };
  const carats = +(line.shortfall * hit.caratPerStone).toFixed(3);
  const cost = line.section === 'diamond' && hit.avgRatePerCt != null ? carats * hit.avgRatePerCt : null;
  return { carats, cost, nearest: hit.isExact ? null : hit.matchedSizeStr };
}

export function summariseCost(lines: CheckLine[], costs: Map<string, LineCost>) {
  let total = 0, priced = 0, unpriced = 0, nearest = 0, carats = 0;
  for (const l of lines) {
    if (l.shortfall <= 0) continue;
    const c = costs.get(l.key);
    if (c?.carats != null) carats += c.carats;
    if (c?.cost != null) { total += c.cost; priced++; if (c.nearest) nearest++; } else unpriced++;
  }
  return { total, priced, unpriced, nearest, carats: +carats.toFixed(3) };
}

/** Substitutes ordered by how close they are to the size that is short. */
export function nearestFirst(line: CheckLine): Substitute[] {
  const want = parseSize(line.size), area = (s: string) => { const p = parseSize(s); return p.L == null ? Infinity : p.L * (p.W ?? p.L); };
  const target = want.L == null ? 0 : want.L * (want.W ?? want.L);
  return [...line.substitutes].sort((a, b) => Math.abs(area(a.size) - target) - Math.abs(area(b.size) - target));
}

/** Plain text for a message to a supplier: one line per stone that is short, grouped by section. */
export function shoppingList(lines: CheckLine[], costs: Map<string, LineCost>, heading: string): string {
  const short = lines.filter(l => l.shortfall > 0);
  const out: string[] = [heading, ''];
  for (const s of SECTIONS) {
    const list = short.filter(l => l.section === s);
    if (!list.length) continue;
    out.push(SECTION_TITLE[s]);
    for (const l of list) {
      const ct = costs.get(l.key)?.carats;
      out.push(`${l.shape || '?'} ${l.size || '?'} ${l.colour} - ${l.shortfall.toLocaleString('en-IN')} pcs${ct ? ` (about ${ct.toFixed(2)} ct)` : ''}`);
    }
    out.push('');
  }
  const pcs = short.reduce((n, l) => n + l.shortfall, 0);
  out.push(`Total: ${pcs.toLocaleString('en-IN')} pcs, ${short.length} ${short.length === 1 ? 'size' : 'sizes'}`);
  return out.join('\n');
}
