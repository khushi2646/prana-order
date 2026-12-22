// Local development only: fills a LOCAL database with sample orders and diamond ledger entries.
// Refuses to run against anything that is not 127.0.0.1/localhost.
import mongoose from 'mongoose';
const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri)) { console.error('Refusing: not a local database'); process.exit(1); }
const conn = await mongoose.createConnection(uri, { dbName: 'prana-order' }).asPromise();
const led  = await mongoose.createConnection(uri, { dbName: 'diamond_ledger' }).asPromise();
const products = await conn.collection('products').find({ 'stoneLines.0': { $exists: true } }).limit(60).toArray();
const names = [['Aarohi Mehta','9820012345'],['Kavya Shah','9819098765'],['Rhea Kapoor','9833344556'],['Ishita Jain','9920011223'],['Meera Nair','9867123450'],['Tanvi Desai','9821456789'],['Stock',''],['Stock','']];
const stages = ['cad','diamond_procurement','assorting','manufacturing','order_received'];
const day = 864e5; const now = Date.now();
let r = 7; const rnd = n => (r = (r * 1103515245 + 12345) % 2147483648, r % n);
const orders = [];
for (let i = 0; i < 14; i++) {
  const [name, phone] = names[i % names.length]; const stock = name === 'Stock';
  const n = 1 + rnd(4); const prods = [];
  for (let k = 0; k < n; k++) {
    const p = products[rnd(products.length)]; const qty = 1 + rnd(3);
    prods.push({ productRef: p._id, productCode: p.designNumber, isNewProduct: false, quantity: qty,
      goldColours: [['Yellow','White','Rose'][rnd(3)]], goldCarat: ['14kt','18kt','9kt'][rnd(3)], findings: '',
      stoneLines: (p.stoneLines || []).map(s => ({ shape: s.shape, size: s.size, colour: s.colour || 'WHITE', piecesPerUnit: s.count || 0, totalPieces: (s.count || 0) * qty })),
      stage: stages[rnd(5)], remarks: '', isVendorProduct: false, vendorFollowUps: [] });
  }
  if (i % 5 === 0) prods.push({ productRef: null, productCode: 'VENDOR', isNewProduct: false, quantity: 1, goldColours: ['Yellow'], goldCarat: '18kt', stoneLines: [], stage: 'manufacturing', isVendorProduct: true, vendorDescription: 'Polki choker from Jaipur vendor', vendorDesignCode: 'JV-' + (100 + i), vendorFollowUps: [{ date: new Date(now - 2 * day), notes: 'Vendor says ready by Friday' }] });
  orders.push({ orderId: 'ORD-' + String(i + 1).padStart(3, '0'), orderType: stock ? 'stock' : 'customer', customerName: stock ? 'Stock' : name, phoneNumber: phone,
    goldRate: { isFixed: i % 3 === 0, fixedRate: i % 3 === 0 ? 9450 : undefined }, targetBudget: stock ? undefined : 150000 + rnd(8) * 50000,
    deliveryDate: new Date(now + (rnd(40) - 8) * day), isUrgent: i % 4 === 0, remarks: i % 3 === 0 ? 'Customer wants a video before dispatch' : '',
    followUps: i % 2 ? [{ date: new Date(now - rnd(6) * day), notes: 'Called, confirmed design' }] : [], products: prods,
    createdAt: new Date(now - (30 - i * 2) * day), updatedAt: new Date(now - rnd(5) * day) });
}
await conn.collection('orders').deleteMany({}); await conn.collection('orders').insertMany(orders);
const gauge = await conn.collection('diamond_gauge').find({}).toArray();
const cps = (shape, size) => gauge.find(g => g.shape === shape && g.sizeStr === size)?.caratPerStone ?? 0.01;
const combos = new Map();
for (const p of products) for (const s of p.stoneLines || []) if (s.shape && s.size) combos.set(`${s.shape}|${s.size}|${s.colour || 'WHITE'}`, s);
const entries = []; let id = now - 90 * day;
for (const [key] of [...combos].slice(0, 70)) {
  const [shape, size, colour] = key.split('|'); const c = cps(shape, size);
  const inP = 20 + rnd(200); entries.push({ id: id += 1000, date: new Date(now - (60 + rnd(20)) * day).toISOString().slice(0, 10), type: 'IN', shape, size, colour, pieces: inP, carats: +(inP * c).toFixed(3), ref: 'PUR-' + (1000 + rnd(900)), notes: '' });
  if (rnd(3)) { const outP = rnd(inP); entries.push({ id: id += 1000, date: new Date(now - rnd(40) * day).toISOString().slice(0, 10), type: 'OUT', shape, size, colour, pieces: outP, carats: +(outP * c).toFixed(3), ref: 'ORD-' + String(1 + rnd(14)).padStart(3, '0'), notes: '' }); }
}
await led.collection('data').updateOne({ _id: 'ledger' }, { $set: { entries, shapes: ['ROUND','PRINCESS','PEAR','OVAL','MARQUISE','HEART','CUSHION','EMERALD','TRILLION','RADIANT','LOZENGE','BAGUETTE'], colours: ['WHITE','YELLOW','PINK','BLUE','GREEN','BROWN','BLACK'], sizes: [...new Set(entries.map(e => e.size))] } }, { upsert: true });
console.log(`Seeded ${orders.length} orders, ${entries.length} ledger entries`);
await conn.close(); await led.close();
