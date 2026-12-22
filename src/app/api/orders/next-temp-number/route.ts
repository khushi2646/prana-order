import { NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import { nextTempCode } from '@/lib/tempCode';

/** GET /api/orders/next-temp-number — the T-number the next new piece on an order will get (preview only; the server allots it on save). */
export async function GET() {
  try {
    await connectDB();
    return NextResponse.json({ code: await nextTempCode() });
  } catch (err) {
    return NextResponse.json({ message: err instanceof Error ? err.message : 'Server error' }, { status: 500 });
  }
}
