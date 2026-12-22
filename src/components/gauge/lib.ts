// Small pure helpers shared by the gauge screen's components.
import { canonSize, fmtINR, type GaugeEntry, type StockGroup } from '@/lib/domain';

export const up = (s?: string | null) => (s || '').toUpperCase().trim();
/** Canonical size of a gauge row (old rows are not migrated, so never read `sizeStr` raw). */
export const sizeOf = (e: Pick<GaugeEntry, 'shape' | 'sizeStr'>) => canonSize(up(e.shape), e.sizeStr);
/** Match key: SHAPE|canonical size. */
export const entryKey = (shape?: string | null, size?: string | number | null) => `${up(shape)}|${canonSize(up(shape), size)}`;
export const keyOf = (e: Pick<GaugeEntry, 'shape' | 'sizeStr'>) => entryKey(e.shape, e.sizeStr);
export const entryLabel = (e: Pick<GaugeEntry, 'shape' | 'sizeStr'>) => `${up(e.shape)} ${sizeOf(e)}`;

export const fmtCarat = (v: number) => String(parseFloat(v.toFixed(4)));
export const fmtPcsPerCt = (carat: number) => (carat > 0 ? (1 / carat).toFixed(2) : '—');
export const stonePrice = (carat: number, rate: number | null | undefined) => (rate == null || !(carat > 0) ? null : carat * rate);
/** Small amounts keep their paise (a 0.005 ct stone costs a few rupees). */
export const fmtMoney = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : v >= 100 ? fmtINR(v) : `₹${v.toFixed(2)}`);

export interface StockSum { pcs: number; ct: number; colours: { colour: string; pcs: number }[] }
/** Pieces in stock per shape + size, all colours together. */
export function stockByStone(stockList: StockGroup[]): Map<string, StockSum> {
  const map = new Map<string, StockSum>();
  for (const g of stockList) {
    const k = entryKey(g.shape, g.size);
    let s = map.get(k);
    if (!s) { s = { pcs: 0, ct: 0, colours: [] }; map.set(k, s); }
    s.pcs += g.netPcs; s.ct += g.netCt;
    if (g.netPcs !== 0) s.colours.push({ colour: g.colour, pcs: g.netPcs });
  }
  return map;
}

const ALIASES: Record<string, string> = { R: 'ROUND', RD: 'ROUND', RND: 'ROUND', RBC: 'ROUND', BR: 'ROUND', MQ: 'MARQUISE', MAR: 'MARQUISE', PS: 'PEAR', OV: 'OVAL', EM: 'EMERALD', PR: 'PRINCESS', CU: 'CUSHION', BAG: 'BAGUETTE', BG: 'BAGUETTE', HS: 'HEART' };
const SIZE_IN_TEXT = /(\d+(?:\.\d+)?|\.\d+)\s*(?:MM)?\s*(?:[X×*]\s*(\d+(?:\.\d+)?|\.\d+)\s*(?:MM)?)?/;

/** "pear 5x3", "5x3 pear", "1.2", "rd 1.2" -> shape + canonical size. A bare single number means round. */
export function parseLookup(text: string, shapes: string[]): { shape: string; size: string; known: boolean } | null {
  const t = text.toUpperCase();
  const m = t.match(SIZE_IN_TEXT);
  if (!m) return null;
  const word = (t.slice(0, m.index) + ' ' + t.slice((m.index ?? 0) + m[0].length)).replace(/[^A-Z ]/g, ' ').trim().replace(/\s+/g, ' ');
  let shape = '';
  if (!word) shape = m[2] == null ? 'ROUND' : '';
  else shape = shapes.find(s => s === word) ?? ALIASES[word] ?? shapes.find(s => s.startsWith(word)) ?? shapes.find(s => s.includes(word)) ?? word;
  if (!shape) return null;
  return { shape, size: canonSize(shape, m[2] != null ? `${m[1]}X${m[2]}` : m[1]), known: shapes.includes(shape) };
}
