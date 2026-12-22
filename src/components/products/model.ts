// The catalogue's view model: what can be sorted, grouped, searched and counted. Pure functions, no React.
import { CATEGORIES, PRODUCT_STATUSES } from '@/lib/catalog';
import { LOOK_SIZES, designNum, type ProductLite } from '@/lib/domain';

export type Group = '' | 'category' | 'style' | 'look';
export type View = 'grid' | 'table';
export type Density = 'comfortable' | 'compact';
export const NONE = 'none';

export const statusOf = (p: ProductLite) => p.status || 'Pending';
export const lookOf = (p: ProductLite) => p.lookSize || NONE;

// ── Sorting ───────────────────────────────────────────────────────────────────

/** Everything the list can be ordered by. `num` is the P-number without its category prefix (change-brief item 9). */
export type SortCol = 'created' | 'updated' | 'num' | 'category' | 'style' | 'look' | 'size' | 'g9' | 'g14' | 'g18' | 'diaPcs' | 'diaCt' | 'csPcs' | 'csCt' | 'status';
export type SortDir = 'asc' | 'desc';
export interface SortState { col: SortCol; dir: SortDir }

/** The named sorts offered in the Sort menu (and used in links from before the redesign). */
export const SORTS: { value: string; label: string; col: SortCol; dir: SortDir }[] = [
  { value: 'newest', label: 'Newest', col: 'created', dir: 'desc' },
  { value: 'oldest', label: 'Oldest', col: 'created', dir: 'asc' },
  { value: 'updated', label: 'Recently updated', col: 'updated', dir: 'desc' },
  { value: 'num-desc', label: 'Design number, high to low', col: 'num', dir: 'desc' },
  { value: 'num-asc', label: 'Design number, low to high', col: 'num', dir: 'asc' },
];
/** Old links used az / za for the design-number sorts. */
const SORT_ALIAS: Record<string, string> = { az: 'num-desc', za: 'num-asc' };
const COL_LABEL: Record<SortCol, string> = {
  created: 'Added', updated: 'Updated', num: 'Design number', category: 'Category', style: 'Style', look: 'Look size', size: 'Size',
  g9: 'Gold 9kt', g14: 'Gold 14kt', g18: 'Gold 18kt', diaPcs: 'Diamond pieces', diaCt: 'Diamond carats', csPcs: 'Colour stone pieces', csCt: 'Colour stone carats', status: 'Status',
};
const TEXT_COLS = new Set<SortCol>(['category', 'style']);

export function parseSort(raw: string | null): SortState {
  const v = SORT_ALIAS[raw ?? ''] ?? raw ?? '';
  const named = SORTS.find(s => s.value === v);
  if (named) return { col: named.col, dir: named.dir };
  const m = v.match(/^([a-zA-Z0-9]+)-(asc|desc)$/);
  if (m && m[1] in COL_LABEL) return { col: m[1] as SortCol, dir: m[2] as SortDir };
  return { col: 'created', dir: 'desc' };
}
/** Query-string value for a sort; the default (newest) is left out of the URL. */
export function sortParam(s: SortState): string | null {
  const named = SORTS.find(x => x.col === s.col && x.dir === s.dir);
  if (named) return named.value === 'newest' ? null : named.value;
  return `${s.col}-${s.dir}`;
}
export function sortLabel(s: SortState): string {
  const named = SORTS.find(x => x.col === s.col && x.dir === s.dir);
  if (named) return named.label;
  return `${COL_LABEL[s.col]}, ${TEXT_COLS.has(s.col) ? (s.dir === 'asc' ? 'A to Z' : 'Z to A') : s.dir === 'asc' ? 'low to high' : 'high to low'}`;
}

const byNumber = (a: ProductLite, b: ProductLite) => designNum(a.designNumber) - designNum(b.designNumber) || a.designNumber.localeCompare(b.designNumber);
const rank = (list: readonly string[], v?: string | null) => { const i = v ? list.indexOf(v) : -1; return i === -1 ? null : i; };

function sortValue(p: ProductLite, col: SortCol): string | number | null {
  switch (col) {
    case 'created': return p.createdAt || null;
    case 'updated': return p.updatedAt || p.createdAt || null;
    case 'category': return p.category?.toLowerCase() || null;
    case 'style': return p.style?.toLowerCase() || null;
    case 'look': return rank(LOOK_SIZES, p.lookSize);
    case 'size': {
      const aana = (p.size ?? '').match(/^(\d+)[.-](\d+)\s*aa?na/i); // 2.10 aana comes after 2.9 aana
      if (aana) return +aana[1] * 100 + +aana[2];
      const n = parseFloat(p.size ?? ''); return Number.isFinite(n) ? n : null;
    }
    case 'g9': return p.goldWeights?.nineKt ?? null;
    case 'g14': return p.goldWeights?.fourteenKt ?? null;
    case 'g18': return p.goldWeights?.eighteenKt ?? null;
    case 'diaPcs': return p.totalDiamondPcs || null;
    case 'diaCt': return p.totalDiamondWeight || null;
    case 'csPcs': return p.totalColourstonePcs || null;
    case 'csCt': return p.totalColourStoneWeight || null;
    case 'status': return rank(PRODUCT_STATUSES, statusOf(p));
    default: return null;
  }
}

/** Comparator for a sort. Rows without a value always go last, whichever way the column is sorted. */
export function sorter(s: SortState): (a: ProductLite, b: ProductLite) => number {
  if (s.col === 'num') return s.dir === 'asc' ? byNumber : (a, b) => byNumber(b, a);
  const sign = s.dir === 'asc' ? 1 : -1;
  return (a, b) => {
    const x = sortValue(a, s.col), y = sortValue(b, s.col);
    if (x == null || y == null) return x == null && y == null ? byNumber(b, a) : x == null ? 1 : -1;
    const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return d ? d * sign : byNumber(b, a);
  };
}

// ── Grouping ──────────────────────────────────────────────────────────────────

export const GROUPS: { value: Group; label: string }[] = [
  { value: '', label: 'No grouping' }, { value: 'category', label: 'Category' }, { value: 'style', label: 'Style' }, { value: 'look', label: 'Look size' },
];
export function groupOf(p: ProductLite, group: Group): string {
  return group === 'category' ? p.category || '' : group === 'style' ? p.style || '' : group === 'look' ? p.lookSize || '' : '';
}
export function groupLabel(key: string, group: Group): string {
  return key || (group === 'category' ? 'No category' : group === 'style' ? 'No style' : 'Look size not set');
}
export function groupRank(key: string, group: Group): number {
  if (!key) return 9999;
  const list: readonly string[] = group === 'category' ? CATEGORIES : group === 'look' ? LOOK_SIZES : [];
  const i = list.indexOf(key);
  return i === -1 ? 999 : i;
}
/** "Small 4 · Medium 9 · Not set 2": how a group splits on the other axis (look size, or category when grouped by look size). */
export function breakdown(items: ProductLite[], group: Group): { label: string; count: number }[] {
  const by: Group = group === 'look' ? 'category' : 'look';
  const counts = new Map<string, number>();
  for (const p of items) { const k = groupOf(p, by); counts.set(k, (counts.get(k) ?? 0) + 1); }
  const rows = [...counts.entries()].sort((a, b) => (by === 'look' ? groupRank(a[0], by) - groupRank(b[0], by) : b[1] - a[1] || a[0].localeCompare(b[0])));
  if (by === 'look' && rows.length === 1 && !rows[0][0]) return [];
  return rows.map(([k, n]) => ({ label: k || (by === 'look' ? 'Not set' : 'No category'), count: n }));
}

// ── Search + filters + live counts ────────────────────────────────────────────

export interface Filters { q: string; statuses: string[]; category: string; style: string; look: string }
export interface Counts { status: Map<string, number>; category: Map<string, number>; style: Map<string, number>; look: Map<string, number> }

const haystack = (p: ProductLite) =>
  `${p.designNumber} ${p.category ?? ''} ${p.style ?? ''} ${p.queueCode ?? ''} ${(p.styles ?? []).join(' ')} ${p.size ?? ''} ${p.lookSize ?? ''} ${statusOf(p)}`.toLowerCase();
export const buildHay = (all: ProductLite[]) => new Map(all.map(p => [p._id, haystack(p)]));

/**
 * One pass over the catalogue: the rows that match everything, plus per-option counts.
 * Each facet's counts ignore that facet's own choice, so a number shows what picking the option would give.
 */
export function filterProducts(all: ProductLite[], hay: Map<string, string>, f: Filters): { filtered: ProductLite[]; counts: Counts } {
  // A word matches anywhere in the text; "rings" also finds "ring".
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered: ProductLite[] = [];
  const counts: Counts = { status: new Map(), category: new Map(), style: new Map(), look: new Map() };
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const p of all) {
    if (words.length) { const h = hay.get(p._id) ?? ''; if (!words.every(w => h.includes(w) || (w.length > 3 && w.endsWith('s') && h.includes(w.slice(0, -1))))) continue; }
    const okStatus = !f.statuses.length || f.statuses.includes(statusOf(p));
    const okCategory = !f.category || p.category === f.category;
    const okStyle = !f.style || p.style === f.style;
    const okLook = !f.look || lookOf(p) === f.look;
    if (okCategory && okStyle && okLook) bump(counts.status, statusOf(p));
    if (okStatus && okStyle && okLook) bump(counts.category, p.category || '');
    if (okStatus && okCategory && okLook) bump(counts.style, p.style || '');
    if (okStatus && okCategory && okStyle) bump(counts.look, lookOf(p));
    if (okStatus && okCategory && okStyle && okLook) filtered.push(p);
  }
  return { filtered, counts };
}

// ── Small text helpers shared by the card, the table and the quick look ───────

const trim3 = (n?: number | null) => (n == null ? null : `${+n.toFixed(3)}`);
export const grams = trim3;
export const GOLD_KEYS = [['9kt', 'nineKt'], ['14kt', 'fourteenKt'], ['18kt', 'eighteenKt']] as const;
/** "14kt 3.2 g" or "9kt 2.9 · 14kt 3.2 · 18kt 3.8 g"; empty when no weight is recorded. */
export function goldText(p: Pick<ProductLite, 'goldWeights'>): string {
  const parts = GOLD_KEYS.filter(([, k]) => p.goldWeights?.[k] != null).map(([label, k]) => `${label} ${trim3(p.goldWeights?.[k])}`);
  return parts.length ? `${parts.join(' · ')} g` : '';
}
export function stoneText(pcs?: number | null, ct?: number | null): string {
  if (!pcs && !ct) return '';
  return [pcs ? `${pcs} pcs` : '', ct ? `${trim3(ct)} ct` : ''].filter(Boolean).join(' · ');
}
export const sizeText = (size?: string | null) => (size ? size : '');
