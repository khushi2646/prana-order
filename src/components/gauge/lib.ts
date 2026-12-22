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

export const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])[a-z]/g, c => c.toUpperCase());
export const areaOf = (e: Pick<GaugeEntry, 'L' | 'W'>) => (e.W != null ? e.L * e.W : e.L * e.L);
export const bySize = (a: GaugeEntry, b: GaugeEntry) => a.L - b.L || (a.W ?? 0) - (b.W ?? 0);
/** What the pieces in stock are worth at the average rate: pieces x price per stone. Null when there is no rate or no stock. */
export const stockValue = (e: Pick<GaugeEntry, 'caratPerStone' | 'avgRatePerCt'>, s?: StockSum) => {
  const price = stonePrice(e.caratPerStone, e.avgRatePerCt);
  return price != null && s && s.pcs > 0 ? price * s.pcs : null;
};
/** Short money for headline figures: ₹4.2 L, ₹1.3 Cr. */
export const fmtMoneyShort = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : fmtINR(v));

/**
 * Round weights must rise with the diameter. Where one does not, point at the entry that is out of line
 * with its neighbours (usually a typing slip), so it can be checked. Returns entry id -> a plain sentence.
 */
export function oddRoundWeights(entries: GaugeEntry[]): Map<string, string> {
  const r = entries.filter(e => e.type === 'ROUND').sort(bySize), out = new Map<string, string>();
  const say = (e: GaugeEntry) => `${sizeOf(e)} is ${fmtCarat(e.caratPerStone)} ct`;
  for (let i = 1; i < r.length; i++) {
    if (r[i].caratPerStone >= r[i - 1].caratPerStone) continue;
    // A dip (this one is too light) unless the next size also sits below the previous one, which makes the previous one a spike.
    const spike = i + 1 < r.length && r[i + 1].caratPerStone < r[i - 1].caratPerStone && (i < 2 || r[i].caratPerStone >= r[i - 2].caratPerStone);
    const bad = spike ? i - 1 : i;
    const near = [r[bad - 1], r[bad + 1]].filter(Boolean).map(say).join(' and ');
    out.set(r[bad]._id, `${spike ? 'Heavier' : 'Lighter'} than the sizes around it (${near}). Worth checking.`);
  }
  return out;
}

/** Sizes that have stones in the ledger but no gauge entry, so they cannot be weighed or priced. */
export function missingFromGauge(entries: GaugeEntry[], stockList: StockGroup[]): { shape: string; size: string; pcs: number }[] {
  const have = new Set(entries.map(keyOf)), out = new Map<string, { shape: string; size: string; pcs: number }>();
  for (const g of stockList) {
    const k = entryKey(g.shape, g.size);
    if (have.has(k) || !up(g.shape)) continue;
    const row = out.get(k) ?? { shape: up(g.shape), size: canonSize(up(g.shape), g.size), pcs: 0 };
    row.pcs += g.netPcs; out.set(k, row);
  }
  return [...out.values()].filter(r => r.pcs > 0).sort((a, b) => a.shape.localeCompare(b.shape) || (parseFloat(a.size) - parseFloat(b.size)));
}
