import Order from '@/models/Order';

/** Next free temporary number (T0001, T0002…) across every order. Call after connectDB(). */
export async function nextTempCode(): Promise<string> {
  const rows = await Order.aggregate<{ _id: null; codes: string[] }>([
    { $unwind: '$products' },
    { $match: { 'products.productCode': { $regex: /^T\d+$/i } } },
    { $group: { _id: null, codes: { $addToSet: '$products.productCode' } } },
  ]);
  const max = (rows[0]?.codes ?? []).reduce((m, c) => Math.max(m, parseInt(c.slice(1), 10) || 0), 0);
  return `T${String(max + 1).padStart(4, '0')}`;
}
