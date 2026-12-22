'use client';
// Saving for the product page: every edit updates the cache first (so the screen changes instantly),
// then goes to the server one at a time, in order. If a save fails the cache is re-read and a toast explains why.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, keys, mutate, patchProductLite, refresh, setProduct } from '@/lib/client';
import { canonSize, lookupGaugeBySize, stockKey, type GaugeEntry, type GaugeHit, type GoldWeights, type Product, type ProductLite, type ProductVersion, type StockGroup, type StoneLine } from '@/lib/domain';
import { toast } from '@/components/kit';

type Nullable<T> = { [K in keyof T]?: T[K] | null };
export type ProductPatch = Nullable<Omit<Product, '_id' | 'changelog' | 'versions' | 'manufacturingRuns' | 'linkedProducts' | 'createdAt' | 'updatedAt'>>;
export type VersionPatch = Nullable<Pick<ProductVersion, 'name' | 'size' | 'goldWeights' | 'rhodiumInstruction' | 'remarks' | 'stoneLines'>>;

/** Fields that also live on the light catalogue row, so lists and pickers update at the same moment. */
const LITE_KEYS = ['designNumber', 'category', 'categoryCode', 'style', 'styleCode', 'queueCode', 'size', 'cadImageUrl', 'referenceImageUrl', 'goldWeights', 'status', 'styles', 'distinctiveness', 'lookSize'] as const;

export interface ProductEditor {
  /** Queue any request that returns the updated product. `optimistic` is applied to the cached product straight away. */
  run: (request: () => Promise<Product>, optimistic?: (p: Product) => Product) => Promise<Product>;
  /** PUT /api/products/:id */
  update: (patch: ProductPatch) => Promise<Product>;
  /** PUT /api/products/:id/versions/:n */
  updateVersion: (versionNumber: number, patch: VersionPatch) => Promise<Product>;
}

export function useProductEditor(id: string): ProductEditor {
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);

  const run = useCallback<ProductEditor['run']>((request, optimistic) => {
    if (optimistic) void mutate<Product>(keys.product(id), p => (p ? optimistic(p) : p), { revalidate: false });
    pending.current++;
    const job = queue.current.then(request);
    queue.current = job.catch(() => {});
    return job.then(
      updated => { pending.current--; if (pending.current === 0) setProduct(updated); return updated; },
      (e: unknown) => { pending.current--; toast.error(e); void refresh(keys.product(id), keys.products); throw e; },
    );
  }, [id]);

  const update = useCallback<ProductEditor['update']>(patch => {
    const lite: Record<string, unknown> = {};
    for (const k of LITE_KEYS) if (k in patch) lite[k] = patch[k];
    if (Object.keys(lite).length) patchProductLite(id, lite as Partial<ProductLite>);
    return run(() => api<Product>(keys.product(id), { method: 'PUT', body: patch }), p => ({ ...p, ...patch }) as Product);
  }, [id, run]);

  const updateVersion = useCallback<ProductEditor['updateVersion']>((versionNumber, patch) => run(
    () => api<Product>(`${keys.product(id)}/versions/${versionNumber}`, { method: 'PUT', body: patch }),
    p => ({ ...p, versions: p.versions.map(v => (v.versionNumber === versionNumber ? ({ ...v, ...patch }) as ProductVersion : v)) }),
  ), [id, run]);

  return { run, update, updateVersion };
}

/** "Saved" tick state for one field: `track(promise)` shows the tick for a moment once the save has landed. */
export function useSavedTick(): [boolean, <T>(p: Promise<T>) => Promise<T>] {
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const track = useCallback(<T,>(p: Promise<T>) => {
    p.then(() => { setSaved(true); clearTimeout(timer.current); timer.current = setTimeout(() => setSaved(false), 1800); }, () => setSaved(false));
    return p;
  }, []);
  return [saved, track];
}

// ── The base product (V1) and each saved version share these fields ───────────

export interface Slot {
  /** 1 = the base product, otherwise the version number */
  number: number;
  label: string;
  name?: string | null;
  size?: string | null;
  goldWeights?: GoldWeights;
  rhodiumInstruction?: string;
  remarks?: string;
  stoneLines: StoneLine[];
  createdAt?: string;
}

export function slotsOf(p: Product): Slot[] {
  const base: Slot = { number: 1, label: 'V1', size: p.size, goldWeights: p.goldWeights, rhodiumInstruction: p.rhodiumInstruction, remarks: p.remarks, stoneLines: p.stoneLines ?? [] };
  const rest = [...(p.versions ?? [])].sort((a, b) => a.versionNumber - b.versionNumber).map<Slot>(v => ({
    number: v.versionNumber, label: v.name || `V${v.versionNumber}`, name: v.name, size: v.size, goldWeights: v.goldWeights,
    rhodiumInstruction: v.rhodiumInstruction, remarks: v.remarks, stoneLines: v.stoneLines ?? [], createdAt: v.createdAt,
  }));
  return [base, ...rest];
}

const DIAMOND = new Set(['Diamond', 'Colored Diamond']);
/** Diamond / colour-stone totals worked out from the lines themselves (same rule the server applies on save). */
export function lineTotals(lines: StoneLine[] = []) {
  let dW = 0, dP = 0, cW = 0, cP = 0;
  for (const l of lines) {
    if (DIAMOND.has(l.stoneType ?? '')) { dW += l.totalWeight ?? 0; dP += l.count ?? 0; }
    else if (l.stoneType) { cW += l.totalWeight ?? 0; cP += l.count ?? 0; }
  }
  return { dW: +dW.toFixed(3), dP, cW: +cW.toFixed(3), cP };
}

export const GOLD_KEYS = [['nineKt', '9kt'], ['fourteenKt', '14kt'], ['eighteenKt', '18kt']] as const;
export function goldText(gw?: GoldWeights | null): string {
  return GOLD_KEYS.filter(([k]) => gw?.[k] != null).map(([k, label]) => `${label} ${+(gw![k] as number).toFixed(3)} g`).join(' · ');
}

// ── Stone maths: gauge weight, gauge rate and ledger stock for each line ──────

export const isDiamond = (l: Pick<StoneLine, 'stoneType'>) => DIAMOND.has(l.stoneType ?? '');

export interface LineMath {
  hit: GaugeHit | null;
  /** carat per stone from the gauge */
  each: number | null;
  /** rupees per carat from the gauge; diamonds only (the gauge holds diamond rates) */
  rate: number | null;
  /** weight on the line × rate */
  value: number | null;
  /** what the ledger holds for this shape + size + colour */
  stock: StockGroup | undefined;
}
export function lineMath(l: StoneLine, gauge: GaugeEntry[] | undefined, stock: Map<string, StockGroup>): LineMath {
  const hit = l.shape && l.size ? lookupGaugeBySize(gauge, l.shape, l.size) : null;
  const rate = isDiamond(l) && hit?.avgRatePerCt != null ? hit.avgRatePerCt : null;
  const value = rate != null && (l.totalWeight ?? 0) > 0 ? (l.totalWeight as number) * rate : null;
  return { hit, each: hit?.caratPerStone ?? null, rate, value, stock: l.shape && l.size ? stock.get(stockKey(l.shape, l.size, l.colour)) : undefined };
}

/** Estimated diamond cost at gauge rates, and how many diamond lines could not be priced (no rate or no weight). */
export function diamondCost(lines: StoneLine[], gauge: GaugeEntry[] | undefined) {
  let cost = 0, unpriced = 0, diamonds = 0;
  for (const l of lines) {
    if (!isDiamond(l)) continue;
    diamonds++;
    const rate = l.shape && l.size ? lookupGaugeBySize(gauge, l.shape, l.size)?.avgRatePerCt : null;
    if (rate != null && (l.totalWeight ?? 0) > 0) cost += (l.totalWeight as number) * rate; else unpriced++;
  }
  return { cost, unpriced, diamonds };
}

const stoneSig = (lines: StoneLine[] = []) => JSON.stringify(lines.map(l => [l.stoneType ?? '', (l.shape ?? '').toUpperCase(), canonSize(l.shape, l.size), (l.colour ?? '').toUpperCase(), l.count ?? null, l.totalWeight ?? null]));
/** What a version changes compared with V1, as short words for its tab: ["size", "18kt", "stones"]. */
export function slotDiff(base: Slot, s: Slot): string[] {
  const out: string[] = [];
  if ((s.size ?? '') !== (base.size ?? '')) out.push('size');
  for (const [k, label] of GOLD_KEYS) if ((s.goldWeights?.[k] ?? null) !== (base.goldWeights?.[k] ?? null)) out.push(label);
  if (stoneSig(s.stoneLines) !== stoneSig(base.stoneLines)) out.push('stones');
  if ((s.rhodiumInstruction ?? '') !== (base.rhodiumInstruction ?? '')) out.push('rhodium');
  return out;
}
