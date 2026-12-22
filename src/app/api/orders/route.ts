import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import Order from '@/models/Order';
import { jsonCached } from '@/lib/http';
import { normalizeOrderProduct } from '@/lib/normalize';
import { nextTempCode } from '@/lib/tempCode';

// ── GET /api/orders ───────────────────────────────────────────────────────────

export async function GET(request: NextRequest) {
  try {
    await connectDB();
    const orders = await Order.find().sort({ createdAt: -1 }).lean();
    return jsonCached(request, orders);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}

// ── POST /api/orders ──────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  try {
    await connectDB();

    const body = await request.json();
    delete body.status; delete body.closedAt;
    if (Array.isArray(body.products)) {
      // New pieces with no catalogue design get temporary T-numbers here, in line order (used by Duplicate order).
      let next = 0;
      for (const p of body.products as Record<string, unknown>[]) {
        if (p.isNewProduct === true && !p.productRef && p.isVendorProduct !== true && /^T\d*$/i.test(String(p.productCode ?? 'T'))) {
          if (!next) next = parseInt((await nextTempCode()).slice(1), 10);
          p.productCode = `T${String(next++).padStart(4, '0')}`;
        }
      }
      body.products = body.products.map(normalizeOrderProduct);
    }

    if (!body.orderType || !body.customerName) {
      return NextResponse.json(
        { message: 'orderType and customerName are required' },
        { status: 400 },
      );
    }

    // Retry once or twice if two people create an order at the same moment.
    for (let attempt = 0; ; attempt++) {
      const ids = await Order.find({}, { orderId: 1, _id: 0 }).lean();
      const maxNum = ids.reduce((max, o) => {
        const num = parseInt((o.orderId as string)?.replace('ORD-', '') ?? '0');
        return isNaN(num) ? max : Math.max(max, num);
      }, 0);
      const orderId = `ORD-${String(maxNum + 1).padStart(3, '0')}`;
      try {
        const order = await Order.create({ ...body, orderId });
        return NextResponse.json(order, { status: 201 });
      } catch (e) {
        if ((e as { code?: number }).code === 11000 && attempt < 3) continue;
        throw e;
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Bad request';
    return NextResponse.json({ message }, { status: 400 });
  }
}
