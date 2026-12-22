// Stock check maths. Pure functions: requirement lines from products or orders, matched against ledger stock.
// Every match goes through stockKey (shape + canonical size + colour) — never raw size text.
import { activeProducts, canonSize, parseSize, stockKey, type Order, type Product, type StockGroup, type StoneLine } from '@/lib/domain';

export type Section = 'diamond' | 'coloured';
export const SECTION_TITLE: Record<Section, string> = { diamond: 'Diamonds', coloured: 'Coloured stones and coloured diamonds' };
export const SECTIONS: Section[] = ['diamond', 'coloured'];

export interface CheckRef { orderId?: string; productCode: string; pieces: number }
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
      if (pcs > 0) g.refs.push({ productCode: p.designNumber, pieces: pcs });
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
        if (pcs > 0) g.refs.push({ orderId: o.orderId, productCode: p.productCode, pieces: pcs });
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
