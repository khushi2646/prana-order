import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import Product from '@/models/Product';
import { fail } from '@/lib/http';

// POST /api/products/batch { ids: string[] } — full stone lines and versions for several products in one call
// (replaces one request per product on the orders, stock-check and print screens).
export async function POST(request: NextRequest) {
  try {
    const { ids } = await request.json() as { ids?: string[] };
    const valid = [...new Set((ids ?? []).filter(id => mongoose.isValidObjectId(id)))].slice(0, 500);
    if (!valid.length) return NextResponse.json([]);
    await connectDB();
    const products = await Product.find({ _id: { $in: valid } }).select('-changelog').lean();
    return NextResponse.json(products);
  } catch (err) { return fail(err); }
}
