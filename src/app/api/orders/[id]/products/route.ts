import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import Order from '@/models/Order';
import { normalizeOrderProduct } from '@/lib/normalize';
import { nextTempCode } from '@/lib/tempCode';

type Ctx = { params: Promise<{ id: string }> };

// ── POST /api/orders/[id]/products ────────────────────────────────────────────

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    await connectDB();
    const { id } = await params;

    const order = await Order.findById(id);
    if (!order) return NextResponse.json({ message: 'Order not found' }, { status: 404 });

    const body = await request.json() as Record<string, unknown>;

    // A piece with no catalogue design yet gets a temporary T-number here; a P-number is only ever allotted in the catalogue.
    const isTemp = body.isNewProduct === true && !body.productRef && body.isVendorProduct !== true;
    if (isTemp) body.productCode = await nextTempCode();

    if (!body.productCode || body.quantity == null) {
      return NextResponse.json(
        { message: 'productCode and quantity are required' },
        { status: 400 },
      );
    }

    const quantity = Number(body.quantity);

    // Recalculate totalPieces for each stone line
    if (Array.isArray(body.stoneLines)) {
      body.stoneLines = (body.stoneLines as Record<string, unknown>[]).map(sl => ({
        ...sl,
        totalPieces:
          sl.piecesPerUnit != null
            ? Number(sl.piecesPerUnit) * quantity
            : sl.totalPieces,
      }));
    }

    const product = normalizeOrderProduct({ ...body, quantity });

    order.products.push(product as never);
    await order.save();
    const updated = order.toObject();

    return NextResponse.json(updated);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Bad request';
    return NextResponse.json({ message }, { status: 400 });
  }
}
