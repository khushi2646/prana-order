// Shared types, labels and pure helpers used by both the browser and the API routes.
// Shapes mirror what is already stored in MongoDB — do not rename fields.

// ── Orders ────────────────────────────────────────────────────────────────────

export type Stage = 'cad' | 'diamond_procurement' | 'assorting' | 'manufacturing' | 'order_received';

export const STAGES: { value: Stage; label: string; short: string; tone: Tone }[] = [
  { value: 'cad',                 label: 'CAD',                 short: 'CAD',           tone: 'violet' },
  { value: 'diamond_procurement', label: 'Diamond Procurement', short: 'Procurement',   tone: 'info'   },
  { value: 'assorting',           label: 'Assorting',           short: 'Assorting',     tone: 'warn'   },
  { value: 'manufacturing',       label: 'Manufacturing',       short: 'Manufacturing', tone: 'gold'   },
  { value: 'order_received',      label: 'Order Received',      short: 'Received',      tone: 'ok'     },
];
export const STAGE_INDEX: Record<Stage, number> = { cad: 0, diamond_procurement: 1, assorting: 2, manufacturing: 3, order_received: 4 };
export const stageMeta = (s?: string) => STAGES.find(x => x.value === s) ?? STAGES[0];

export type Tone = 'neutral' | 'brand' | 'gold' | 'ok' | 'warn' | 'danger' | 'info' | 'violet';

export interface OrderStoneLine { shape?: string; size?: string; colour?: string; piecesPerUnit?: number; totalPieces?: number }
export interface FollowUp { date: string; notes: string }

export interface OrderProduct {
  productRef?: string | null;
  productCode: string;
  isNewProduct?: boolean;
  newProductDescription?: string;
  quantity: number;
  goldColours?: string[];
  /** legacy single-colour field on very old orders */
  goldColour?: string;
  goldCarat?: '9kt' | '14kt' | '18kt' | '';
  findings?: string;
  stoneLines?: OrderStoneLine[];
  stage: Stage;
  remarks?: string;
  isVendorProduct?: boolean;
  vendorDescription?: string;
  vendorDesignCode?: string | null;
  vendorReferenceImageUrl?: string | null;
  vendorFollowUps?: FollowUp[];
  /** Cancelled lines stay on the order for the record but are ignored by the board, the diamond totals and auto-close. */
  isCancelled?: boolean;
}

export interface Order {
  _id: string;
  orderId: string;
  orderType: 'stock' | 'customer';
  customerName: string;
  phoneNumber?: string;
  goldRate?: { isFixed?: boolean; fixedRate?: number };
  targetBudget?: number;
  deliveryDate?: string;
  isUrgent: boolean;
  remarks?: string;
  followUps: FollowUp[];
  products: OrderProduct[];
  /** 'closed' is set automatically once every (non-cancelled) product is Order Received. Missing on old records = work it out. */
  status?: 'open' | 'closed';
  closedAt?: string | null;
  /** Closed orders stay in the board's Order Received column until cleared by hand; this marks one that has been cleared. */
  offBoard?: boolean;
  createdAt: string;
  updatedAt: string;
}

export const MAX_ORDER_FOLLOWUPS = 3;
export const MAX_VENDOR_FOLLOWUPS = 5;

// ── Products ──────────────────────────────────────────────────────────────────

export interface StoneLine {
  _id?: string;
  stoneType?: string;
  shape?: string;
  size?: string;
  colour?: string;
  count?: number;
  totalWeight?: number;
  setting?: string;
  remarks?: string;
}
export interface GoldWeights { nineKt?: number; fourteenKt?: number; eighteenKt?: number }
export interface ProductVersion {
  _id?: string; versionNumber: number; name?: string | null; size?: string | null; goldWeights?: GoldWeights;
  totalDiamondWeight?: number; totalDiamondPcs?: number; totalColourStoneWeight?: number; totalColourstonePcs?: number;
  rhodiumInstruction?: string; remarks?: string; stoneLines: StoneLine[]; createdAt?: string;
}
export interface ChangelogEntry { field: string; oldValue?: unknown; newValue?: unknown; changedAt: string }
export interface ManufacturingRun { _id?: string; runNumber: number; orderId?: string; orderMongoId?: string; productCode?: string; createdAt?: string }

/** Light row used for lists, pickers, search and joins. Served by GET /api/products/index. */
export interface ProductLite {
  _id: string;
  designNumber: string;
  category?: string; categoryCode?: string; style?: string; styleCode?: string; queueCode?: string;
  size?: string | null;
  cadImageUrl?: string; referenceImageUrl?: string | null;
  goldWeights?: GoldWeights;
  totalDiamondWeight?: number; totalDiamondPcs?: number; totalColourStoneWeight?: number; totalColourstonePcs?: number;
  status: string;
  styles?: string[];
  distinctiveness?: number | null;
  lookSize?: LookSize | null;
  versionCount: number; stoneLineCount: number; runCount: number; linkCount: number;
  createdAt: string; updatedAt: string;
}

export interface Product extends Omit<ProductLite, 'versionCount' | 'stoneLineCount' | 'runCount' | 'linkCount'> {
  additionalImages: string[];
  rhodiumInstruction?: string;
  remarks?: string;
  stoneLines: StoneLine[];
  versions: ProductVersion[];
  changelog: ChangelogEntry[];
  linkedProducts: string[];
  manufacturingRuns: ManufacturingRun[];
}

export const LOOK_SIZES = ['Small', 'Medium', 'Large'] as const;
export type LookSize = (typeof LOOK_SIZES)[number];

export const STATUS_TONE: Record<string, Tone> = {
  Pending: 'neutral', 'Needs Manual Check': 'warn', Hold: 'gold', Rejected: 'danger', Approved: 'ok',
};

// ── Gauge & ledger ────────────────────────────────────────────────────────────

export interface GaugeEntry { _id: string; type: 'ROUND' | 'FANCY'; shape: string; sizeStr: string; L: number; W: number | null; caratPerStone: number; avgRatePerCt: number | null }

export interface LedgerEntry {
  id: number; date: string; type: 'IN' | 'OUT' | 'CORRECTION';
  shape: string; size: string; colour: string; pieces: number; carats: number; ref?: string; notes?: string;
}
export interface LedgerData { entries: LedgerEntry[]; sizes: string[]; shapes: string[]; colours: string[] }

export interface StockGroup { shape: string; size: string; colour: string; inPcs: number; outPcs: number; inCt: number; outCt: number; netPcs: number; netCt: number }

const up = (s?: string) => (s || '').toUpperCase().trim();
/** Match key for stock: shape + canonical size + colour. "ROUND 1.2" and "ROUND 1.20" are the same stone. */
export const stockKey = (shape?: string, size?: string, colour?: string) => `${up(shape)}|${canonSize(shape, size)}|${up(colour) || 'WHITE'}`;

/** Net stock per shape/size/colour. Same rules the server has always used (corrections may be negative). */
export function buildStock(entries: LedgerEntry[] = []): Map<string, StockGroup> {
  const map = new Map<string, StockGroup>();
  for (const e of entries) {
    const key = stockKey(e.shape, e.size, e.colour);
    let g = map.get(key);
    if (!g) { g = { shape: up(e.shape), size: canonSize(e.shape, e.size), colour: up(e.colour) || 'WHITE', inPcs: 0, outPcs: 0, inCt: 0, outCt: 0, netPcs: 0, netCt: 0 }; map.set(key, g); }
    const p = e.pieces || 0, c = e.carats || 0;
    if (e.type === 'IN') { g.inPcs += p; g.inCt += c; }
    else if (e.type === 'OUT') { g.outPcs += p; g.outCt += c; }
    else if (e.type === 'CORRECTION') { if (p >= 0) g.inPcs += p; else g.outPcs += -p; if (c >= 0) g.inCt += c; else g.outCt += -c; }
  }
  for (const g of map.values()) { g.netPcs = g.inPcs - g.outPcs; g.netCt = +(g.inCt - g.outCt).toFixed(3); }
  return map;
}

// ── Sizes & gauge lookup ──────────────────────────────────────────────────────
// ONE canonical stone-size format everywhere (products, orders, ledger, stock check):
//   two decimals always ("5" -> "5.00"), longer side first for every shape except round
//   ("3x5" -> "5.00X3.00"), round is a single diameter ("1.2" or "1.20X1.20" -> "1.20").
// Sizes are normalised before every save AND before every comparison.

const SIZE_RE = /^\s*(\d+(?:\.\d+)?|\.\d+)\s*(?:mm)?\s*(?:[x×*]\s*(\d+(?:\.\d+)?|\.\d+)\s*(?:mm)?\s*)?$/i;

/** "3.60X1.85" -> { L: 3.6, W: 1.85 }; "1.30" -> { L: 1.3, W: null }. Anything that is not a plain size -> nulls. */
export function parseSize(size?: string | number | null): { L: number | null; W: number | null } {
  if (size == null || size === '') return { L: null, W: null };
  const m = String(size).match(SIZE_RE);
  if (!m) return { L: null, W: null };
  const L = parseFloat(m[1]), W = m[2] != null ? parseFloat(m[2]) : NaN;
  return { L: Number.isFinite(L) ? L : null, W: Number.isFinite(W) ? W : null };
}

/** Canonical stored form of a stone size. Text that is not a plain size is returned trimmed and upper-cased, unchanged otherwise. */
export function canonSize(shape: string | undefined | null, raw: string | number | undefined | null): string {
  if (raw == null) return '';
  const { L, W } = parseSize(raw);
  if (L == null) return String(raw).trim().toUpperCase();
  if (W == null || W === L && up(shape ?? '') === 'ROUND') return L.toFixed(2);
  return `${Math.max(L, W).toFixed(2)}X${Math.min(L, W).toFixed(2)}`;
}
/** Canonical size from separate length / width boxes. */
export function formatSize(shape: string | undefined, L: number | string | null | undefined, W?: number | string | null): string | undefined {
  const l = typeof L === 'string' ? parseFloat(L) : L;
  if (l == null || !Number.isFinite(l)) return undefined;
  const w = typeof W === 'string' ? parseFloat(W) : W;
  return canonSize(shape, w != null && Number.isFinite(w) && up(shape) !== 'ROUND' ? `${l}X${w}` : String(l));
}
/** Kept for readability at call sites: tidy whatever the user typed into the canonical form. */
export const normalizeSize = (shape: string | undefined, raw: string) => canonSize(shape, raw);

export interface GaugeHit { caratPerStone: number; avgRatePerCt: number | null; isExact: boolean; matchedSizeStr: string }

/** Instant, in-browser gauge lookup: exact match on the canonical size, else nearest by length (round) / area (fancy). */
export function lookupGauge(gauge: GaugeEntry[] | undefined, shape?: string, L?: number | null, W?: number | null): GaugeHit | null {
  const s = up(shape);
  if (!gauge?.length || !s || L == null || !Number.isFinite(L)) return null;
  const hit = (e: GaugeEntry, isExact: boolean): GaugeHit => ({ caratPerStone: e.caratPerStone, avgRatePerCt: e.avgRatePerCt, isExact, matchedSizeStr: canonSize(e.shape, e.sizeStr) });
  const hasW = W != null && Number.isFinite(W);
  const target = canonSize(s, hasW ? `${L}X${W}` : String(L));
  const round = s === 'ROUND';
  const area = hasW ? L * (W as number) : L * L;
  let best: GaugeEntry | null = null, d = Infinity;
  for (const e of gauge) {
    if (round ? e.type !== 'ROUND' : (e.type !== 'FANCY' || up(e.shape) !== s)) continue;
    if (canonSize(e.shape, e.sizeStr) === target) return hit(e, true);
    const x = round ? Math.abs(e.L - L) : Math.abs((e.W != null ? e.L * e.W : e.L * e.L) - area);
    if (x < d) { d = x; best = e; }
  }
  return best ? hit(best, false) : null;
}
export function lookupGaugeBySize(gauge: GaugeEntry[] | undefined, shape?: string, size?: string | null): GaugeHit | null {
  const { L, W } = parseSize(size); return lookupGauge(gauge, shape, L, W);
}

// ── Images ────────────────────────────────────────────────────────────────────

export const CLOUDINARY_UPLOAD_URL = 'https://api.cloudinary.com/v1_1/bn8rjdho/image/upload';
export const CLOUDINARY_PRESET = 'prana_reference_images';

/** Display URL for a stored image link (Google Drive share link, Cloudinary, or any direct URL), sized to `w` pixels. */
export function imageUrl(url?: string | null, w = 480): string {
  if (!url) return '';
  const drive = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]+)/) || (url.includes('googleusercontent.com/d/') ? url.match(/\/d\/([\w-]+)/) : null);
  if (drive) return `https://lh3.googleusercontent.com/d/${drive[1]}=w${w}`;
  if (url.includes('res.cloudinary.com') && url.includes('/upload/') && !/\/upload\/[^/]*(w_|f_auto)/.test(url)) return url.replace('/upload/', `/upload/f_auto,q_auto,w_${w}/`);
  return url;
}

// ── Formatting ────────────────────────────────────────────────────────────────

const dFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const dShort = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const dtFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const valid = (v?: string | Date | null) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; };

export const fmtDate = (v?: string | Date | null) => { const d = valid(v); return d ? dFmt.format(d) : '—'; };
export const fmtDateShort = (v?: string | Date | null) => { const d = valid(v); return d ? (d.getFullYear() === new Date().getFullYear() ? dShort.format(d) : dFmt.format(d)) : '—'; };
export const fmtDateTime = (v?: string | Date | null) => { const d = valid(v); return d ? dtFmt.format(d) : '—'; };
/** yyyy-mm-dd in local time, for <input type="date"> */
export const toDateInput = (v?: string | Date | null) => { const d = valid(v); if (!d) return ''; const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
export const todayInput = () => toDateInput(new Date());

/** Whole days from today (negative = past). */
export function daysFromToday(v?: string | Date | null): number | null {
  const d = valid(v); if (!d) return null;
  const a = new Date(); a.setHours(0, 0, 0, 0); const b = new Date(d); b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 864e5);
}
export function relDay(v?: string | Date | null): string {
  const n = daysFromToday(v); if (n == null) return '—';
  if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}
export function timeAgo(v?: string | Date | null): string {
  const d = valid(v); if (!d) return '—';
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`; return fmtDateShort(d);
}

export const fmtINR = (n?: number | null) => (n == null || !Number.isFinite(n) ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`);
export const fmtNum = (n?: number | null) => (n == null || !Number.isFinite(n) ? '—' : n.toLocaleString('en-IN'));
export const fmtCt = (n?: number | null, dp = 3) => (n == null || !Number.isFinite(n) ? '—' : `${n.toFixed(dp).replace(/\.?0+$/, '') || '0'} ct`);
export const fmtG = (n?: number | null) => (n == null || !Number.isFinite(n) ? '—' : `${+n.toFixed(3)} g`);
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// ── Order helpers ─────────────────────────────────────────────────────────────

export type DueState = 'done' | 'overdue' | 'today' | 'soon' | 'later' | 'none';
/** Products that still count (not cancelled). */
export const activeProducts = <T extends { isCancelled?: boolean }>(products: T[] = []) => products.filter(p => !p.isCancelled);
/** The auto-close rule: at least one live product and every live product is Order Received. Shared by server and browser. */
export function shouldBeClosed(products: { stage?: string; isCancelled?: boolean }[] = []): boolean {
  const live = activeProducts(products);
  return live.length > 0 && live.every(p => p.stage === 'order_received');
}
export const isOrderClosed = (o: Pick<Order, 'products' | 'status'>) => (o.status ? o.status === 'closed' : shouldBeClosed(o.products));
export const isOrderDone = isOrderClosed;
export function dueState(o: Pick<Order, 'products' | 'deliveryDate' | 'status'>): DueState {
  if (isOrderDone(o)) return 'done';
  const n = daysFromToday(o.deliveryDate); if (n == null) return 'none';
  return n < 0 ? 'overdue' : n === 0 ? 'today' : n <= 7 ? 'soon' : 'later';
}
/** 0–100: how far the order's products are through the five stages. */
export function orderProgress(o: Pick<Order, 'products'>): number {
  const live = activeProducts(o.products);
  if (!live.length) return 0;
  return Math.round((live.reduce((s, p) => s + (STAGE_INDEX[p.stage] ?? 0), 0) / (live.length * 4)) * 100);
}
export const goldColoursOf = (p: OrderProduct) => (p.goldColours?.length ? p.goldColours : p.goldColour ? [p.goldColour] : []);
/** "RNG-P0317" -> 317. The number after the last P, ignoring the category prefix; -1 when there is none. */
export function designNum(designNumber?: string | null): number {
  const m = (designNumber || '').match(/P(\d+)\s*$/i) || (designNumber || '').match(/(\d+)\D*$/);
  return m ? parseInt(m[1], 10) : -1;
}
/** Temporary number for a piece that is being made on an order before it has a catalogue design (T0001, T0002…). Never a P-number. */
export const isTempCode = (code?: string | null) => /^T\d+$/i.test((code || '').trim());
export const productTitle = (p: OrderProduct) => (p.isVendorProduct ? p.vendorDesignCode || 'Vendor piece' : p.productCode);

export interface Customer { name: string; phone: string; orders: number; lastOrderAt: string }
/** Distinct customers from past orders, most recent first — powers name/phone auto-fill. */
export function customersFrom(orders: Order[] = []): Customer[] {
  const map = new Map<string, Customer>();
  for (const o of orders) {
    if (o.orderType !== 'customer' || !o.customerName) continue;
    const key = o.customerName.trim().toLowerCase();
    const c = map.get(key);
    if (!c) map.set(key, { name: o.customerName.trim(), phone: o.phoneNumber || '', orders: 1, lastOrderAt: o.createdAt });
    else { c.orders++; if (o.createdAt > c.lastOrderAt) { c.lastOrderAt = o.createdAt; if (o.phoneNumber) c.phone = o.phoneNumber; } else if (!c.phone && o.phoneNumber) c.phone = o.phoneNumber; }
  }
  return [...map.values()].sort((a, b) => b.lastOrderAt.localeCompare(a.lastOrderAt));
}

export const waLink = (phone?: string, text?: string) => {
  const digits = (phone || '').replace(/\D/g, ''); if (digits.length < 10) return '';
  return `https://wa.me/${digits.length === 10 ? '91' + digits : digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob(['\ufeff' + rows.map(r => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
