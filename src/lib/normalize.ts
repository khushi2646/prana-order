// Server-side guards applied before anything is written to MongoDB.
import { canonSize, shouldBeClosed } from '@/lib/domain';

type Line = Record<string, unknown>;

/** Canonical size on every stone line (product, version or order line). Returns a new array. */
export function normalizeLines<T>(lines: T): T {
  if (!Array.isArray(lines)) return lines;
  return lines.map((raw: Line) => {
    // Mongoose sub-documents must be turned into plain objects before spreading, or their fields are lost.
    const l = raw && typeof (raw as { toObject?: unknown }).toObject === 'function' ? (raw as unknown as { toObject: () => Line }).toObject() : raw;
    return l && l.size != null && l.size !== '' ? { ...l, size: canonSize(l.shape as string, l.size as string) } : l;
  }) as T;
}

/** Normalise the stone lines of a product body, including any versions sent with it. */
export function normalizeProductBody<T extends Record<string, unknown>>(body: T): T {
  const out: Record<string, unknown> = { ...body };
  if ('stoneLines' in out) out.stoneLines = normalizeLines(out.stoneLines);
  if (Array.isArray(out.versions)) out.versions = (out.versions as Line[]).map(v => (v && 'stoneLines' in v ? { ...v, stoneLines: normalizeLines(v.stoneLines) } : v));
  return out as T;
}

export function normalizeOrderProduct<T extends Record<string, unknown>>(p: T): T {
  return ('stoneLines' in p ? { ...p, stoneLines: normalizeLines(p.stoneLines) } : p) as T;
}

/** Ledger rows: upper-case shape/colour and canonical size, so equal stones always land in one stock row. */
export function normalizeLedgerEntry<T extends Record<string, unknown>>(e: T): T {
  const shape = String(e.shape ?? '').trim().toUpperCase();
  return { ...e, shape, size: canonSize(shape, e.size as string), colour: String(e.colour ?? '').trim().toUpperCase() || 'WHITE' } as T;
}

/** Auto-close: the status an order must have for its current products. */
export function closeFields(products: { stage?: string; isCancelled?: boolean }[], current?: { status?: string; closedAt?: Date | null }) {
  const closed = shouldBeClosed(products);
  return { status: closed ? 'closed' as const : 'open' as const, closedAt: closed ? (current?.status === 'closed' && current.closedAt ? current.closedAt : new Date()) : null, ...(closed ? {} : { offBoard: false }) };
}
