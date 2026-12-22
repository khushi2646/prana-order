// One-off data migration for the December 2026 change requests.
//
//   1. Stone sizes -> one canonical format (two decimals, longer side first except round) in
//      product stone lines (and versions), order stone lines, ledger entries and the ledger size list.
//   2. Orders -> status "closed" where every non-cancelled product is Order Received, else "open".
//
// DRY RUN by default: prints what would change and the stock totals before/after, writes nothing.
//   node scripts/migrate-2026-12.mjs                 (dry run, uses MONGODB_URI from .env.local / env)
//   node scripts/migrate-2026-12.mjs --apply         (writes; saves a JSON backup of the ledger first)
import mongoose from 'mongoose';
import fs from 'node:fs';

const APPLY = process.argv.includes('--apply');
for (const f of ['.env.local', '.env']) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) { const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
}
const uri = process.env.MONGODB_URI;
if (!uri) { console.error('MONGODB_URI is not set'); process.exit(1); }

// ── same rules as src/lib/domain.ts (canonSize, shouldBeClosed) ──────────────
const SIZE_RE = /^\s*(\d+(?:\.\d+)?|\.\d+)\s*(?:mm)?\s*(?:[x×*]\s*(\d+(?:\.\d+)?|\.\d+)\s*(?:mm)?\s*)?$/i;
const up = s => String(s ?? '').toUpperCase().trim();
function canonSize(shape, raw) {
  if (raw == null) return '';
  const m = String(raw).match(SIZE_RE);
  if (!m) return String(raw).trim().toUpperCase();
  const L = parseFloat(m[1]), W = m[2] != null ? parseFloat(m[2]) : null;
  if (W == null || (W === L && up(shape) === 'ROUND')) return L.toFixed(2);
  return `${Math.max(L, W).toFixed(2)}X${Math.min(L, W).toFixed(2)}`;
}
const parseable = raw => SIZE_RE.test(String(raw ?? ''));
const shouldBeClosed = products => { const live = (products ?? []).filter(p => !p.isCancelled); return live.length > 0 && live.every(p => p.stage === 'order_received'); };

function stockTotals(entries, keyFn) {
  const map = new Map();
  for (const e of entries) {
    const k = keyFn(e); const g = map.get(k) ?? { pcs: 0, ct: 0 };
    const p = e.pieces || 0, c = e.carats || 0;
    if (e.type === 'IN') { g.pcs += p; g.ct += c; } else if (e.type === 'OUT') { g.pcs -= p; g.ct -= c; } else if (e.type === 'CORRECTION') { g.pcs += p; g.ct += c; }
    map.set(k, g);
  }
  return map;
}
const sum = map => [...map.values()].reduce((a, g) => ({ pcs: a.pcs + g.pcs, ct: a.ct + g.ct }), { pcs: 0, ct: 0 });

const main = await mongoose.createConnection(uri, { dbName: 'prana-order' }).asPromise();
const led = await mongoose.createConnection(process.env.DIAMOND_LEDGER_URI || uri, { dbName: 'diamond_ledger' }).asPromise();
console.log(`${APPLY ? 'APPLYING' : 'DRY RUN'} on ${uri.replace(/\/\/[^@]*@/, '//***@').split('?')[0]}\n`);

const odd = new Set();
const fixLines = lines => {
  let n = 0;
  for (const l of lines ?? []) {
    if (l.size == null || l.size === '') continue;
    if (!parseable(l.size)) { odd.add(`${l.shape ?? '?'} "${l.size}"`); }
    const c = canonSize(l.shape, l.size);
    if (c !== l.size) { l.size = c; n++; }
  }
  return n;
};

// ── 1a. products ─────────────────────────────────────────────────────────────
let pDocs = 0, pLines = 0;
for await (const p of main.collection('products').find({}, { projection: { stoneLines: 1, versions: 1, designNumber: 1 } })) {
  let n = fixLines(p.stoneLines);
  for (const v of p.versions ?? []) n += fixLines(v.stoneLines);
  if (!n) continue;
  pDocs++; pLines += n;
  if (APPLY) await main.collection('products').updateOne({ _id: p._id }, { $set: { stoneLines: p.stoneLines ?? [], versions: p.versions ?? [] } });
}
console.log(`Products : ${pLines} stone-line sizes to rewrite in ${pDocs} products`);

// ── 1b + 2. orders ───────────────────────────────────────────────────────────
let oDocs = 0, oLines = 0, toClosed = 0, toOpen = 0;
for await (const o of main.collection('orders').find({})) {
  let n = 0;
  for (const p of o.products ?? []) n += fixLines(p.stoneLines);
  const closed = shouldBeClosed(o.products);
  const status = closed ? 'closed' : 'open';
  const set = {};
  if (n) { set.products = o.products; oDocs++; oLines += n; }
  if (o.status !== status) { set.status = status; set.closedAt = closed ? (o.updatedAt ?? new Date()) : null; closed ? toClosed++ : toOpen++; }
  if (APPLY && Object.keys(set).length) await main.collection('orders').updateOne({ _id: o._id }, { $set: set });
}
console.log(`Orders   : ${oLines} stone-line sizes to rewrite in ${oDocs} orders`);
console.log(`Orders   : ${toClosed} to mark closed, ${toOpen} to mark open`);

// ── 1c. ledger ───────────────────────────────────────────────────────────────
const doc = await led.collection('data').findOne({ _id: 'ledger' });
if (doc) {
  const entries = doc.entries ?? [];
  const before = stockTotals(entries, e => `${up(e.shape)}|${up(e.size)}|${up(e.colour) || 'WHITE'}`);
  let changed = 0;
  const next = entries.map(e => {
    if (e.size != null && e.size !== '' && !parseable(e.size)) odd.add(`ledger ${e.shape ?? '?'} "${e.size}"`);
    const size = canonSize(e.shape, e.size);
    if (size !== e.size) changed++;
    return size !== e.size ? { ...e, size } : e;
  });
  const after = stockTotals(next, e => `${up(e.shape)}|${e.size}|${up(e.colour) || 'WHITE'}`);
  const b = sum(before), a = sum(after);
  const sizes = [...new Set((doc.sizes ?? []).map(s => canonSize('', s)))];
  console.log(`\nLedger   : ${changed} of ${entries.length} entries to rewrite`);
  console.log(`  stock rows   before ${before.size}  ->  after ${after.size}  (${before.size - after.size} rows merge)`);
  console.log(`  net pieces   before ${b.pcs}  ->  after ${a.pcs}  ${b.pcs === a.pcs ? 'OK (unchanged)' : 'MISMATCH'}`);
  console.log(`  net carats   before ${b.ct.toFixed(3)}  ->  after ${a.ct.toFixed(3)}  ${Math.abs(b.ct - a.ct) < 1e-6 ? 'OK (unchanged)' : 'MISMATCH'}`);
  console.log(`  size list    ${(doc.sizes ?? []).length} -> ${sizes.length} entries`);
  const merged = [...after.keys()].filter(k => [...before.keys()].filter(bk => { const [s, z, c] = bk.split('|'); return `${s}|${canonSize(s, z)}|${c}` === k; }).length > 1);
  if (merged.length) { console.log(`  rows that merge (${merged.length}):`); for (const k of merged.slice(0, 40)) console.log(`    ${k.replace(/\|/g, '  ')}  =  ${after.get(k).pcs} pcs`); }
  if (b.pcs !== a.pcs || Math.abs(b.ct - a.ct) > 1e-6) { console.error('\nTotals changed. Nothing written.'); process.exit(1); }
  if (APPLY) {
    const backup = `ledger-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    fs.writeFileSync(backup, JSON.stringify(doc));
    await led.collection('data').updateOne({ _id: 'ledger' }, { $set: { entries: next, sizes } });
    console.log(`  ledger backup written to ${backup}`);
  }
} else console.log('\nLedger   : no ledger document found');

if (odd.size) { console.log(`\nLeft as they are (not a plain size, please check by hand): ${odd.size}`); for (const s of [...odd].slice(0, 30)) console.log('   ', s); }
console.log(APPLY ? '\nDone.' : '\nDry run only. Re-run with --apply to write.');
await main.close(); await led.close();
