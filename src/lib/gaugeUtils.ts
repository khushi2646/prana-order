import connectDB from '@/lib/mongodb';
import Product from '@/models/Product';
import { calcStoneTotals } from '@/lib/productUtils';
import { canonSize } from '@/lib/domain';

const up = (s?: string | null) => (s || '').toUpperCase().trim();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Match key for a gauge row or a stone line: SHAPE|canonical size. "ROUND 1.2", "round 1.20X1.20" and "ROUND 1.20" are the same stone. */
export const gaugeKey = (shape?: string | null, size?: string | number | null) => `${up(shape)}|${canonSize(up(shape), size)}`;

/**
 * Clean the fields of a new gauge entry into their stored form: upper-case shape, L ≥ W (longer side first),
 * canonical `sizeStr` (two decimals; round is a single diameter). Returns a plain-sentence error instead when something is wrong.
 */
export function normalizeGaugeInput(body: { type?: unknown; shape?: unknown; L?: unknown; W?: unknown; caratPerStone?: unknown; avgRatePerCt?: unknown }):
  { error: string } | { type: 'ROUND' | 'FANCY'; shape: string; sizeStr: string; L: number; W: number | null; caratPerStone: number; avgRatePerCt: number | null } {
  if (body.type !== 'ROUND' && body.type !== 'FANCY') return { error: 'Type must be Round or Fancy' };
  const shape = body.type === 'ROUND' ? 'ROUND' : up(body.shape == null ? '' : String(body.shape));
  if (!shape) return { error: 'Choose a shape' };
  const type = shape === 'ROUND' ? 'ROUND' : 'FANCY';
  const num = (v: unknown) => (v == null || String(v).trim() === '' ? null : Number(String(v).trim()));
  const l = num(body.L), w = type === 'FANCY' ? num(body.W) : null;
  if (l == null || !Number.isFinite(l) || l <= 0) return { error: 'Length must be a number above zero' };
  if (w != null && (!Number.isFinite(w) || w <= 0)) return { error: 'Width must be a number above zero' };
  const carat = num(body.caratPerStone);
  if (carat == null || !Number.isFinite(carat) || carat <= 0) return { error: 'Carat per stone must be a number above zero' };
  const rate = num(body.avgRatePerCt);
  if (rate != null && (!Number.isFinite(rate) || rate < 0)) return { error: 'Rate per carat must be a number' };
  const L = w != null ? Math.max(l, w) : l, W = w != null ? Math.min(l, w) : null;
  return { type, shape, sizeStr: canonSize(shape, W != null ? `${L}X${W}` : String(L)), L, W, caratPerStone: carat, avgRatePerCt: rate };
}

/**
 * After a gauge entry's carat per stone changes (create or update), recalculate `totalWeight` on every product
 * stone line of that shape + size, and refresh the product-level and version-level stone totals.
 *
 * Sizes are compared in canonical form on both sides (a product may still hold "1.2" or "1.20X1.20", and old gauge rows
 * are not migrated), so the query is broad (by shape) and the exact match happens here in code.
 * Run it in the background (`after()` in a route handler); callers do not wait for it.
 */
export async function backfillProductsForGauge(shape: string, sizeStr: string, caratPerStone: number): Promise<number> {
  await connectDB();
  const target = gaugeKey(shape, sizeStr);
  const shapeRe = new RegExp(`^\\s*${escapeRe(up(shape))}\\s*$`, 'i');
  const matches = (sl: { shape?: string | null; size?: string | null; count?: number | null }) =>
    sl.count != null && sl.size != null && sl.size !== '' && gaugeKey(sl.shape, sl.size) === target;

  const products = await Product.find({ $or: [{ 'stoneLines.shape': shapeRe }, { 'versions.stoneLines.shape': shapeRe }] });
  let updated = 0;

  for (const product of products) {
    let v1Changed = false, versionChanged = false;
    const apply = (sl: { count?: number | null; totalWeight?: number | null }) => {
      const next = parseFloat(((sl.count ?? 0) * caratPerStone).toFixed(3));
      if (sl.totalWeight === next) return false;
      sl.totalWeight = next;
      return true;
    };

    for (const sl of product.stoneLines) if (matches(sl) && apply(sl)) v1Changed = true;

    for (const version of product.versions) {
      let thisVersionChanged = false;
      for (const sl of version.stoneLines) if (matches(sl) && apply(sl)) thisVersionChanged = true;
      if (thisVersionChanged) {
        versionChanged = true;
        const vt = calcStoneTotals(version.stoneLines);
        version.totalDiamondWeight     = vt.totalDiamondWeight;
        version.totalDiamondPcs        = vt.totalDiamondPcs;
        version.totalColourStoneWeight = vt.totalColourStoneWeight;
        version.totalColourstonePcs    = vt.totalColourstonePcs;
      }
    }

    if (v1Changed || versionChanged) {
      if (v1Changed) {
        const t = calcStoneTotals(product.stoneLines);
        product.totalDiamondWeight     = t.totalDiamondWeight;
        product.totalDiamondPcs        = t.totalDiamondPcs;
        product.totalColourStoneWeight = t.totalColourStoneWeight;
        product.totalColourstonePcs    = t.totalColourstonePcs;
        product.markModified('stoneLines');
      }
      if (versionChanged) product.markModified('versions');
      await product.save();
      updated++;
    }
  }

  console.log(`[gauge] backfill: ${updated} product(s) updated for ${target} → ${caratPerStone} ct/stone`);
  return updated;
}
