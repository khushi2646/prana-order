import { NextRequest, NextResponse } from 'next/server';
import { fail } from '@/lib/http';
import connectDB from '@/lib/mongodb';
import DiamondGauge from '@/models/DiamondGauge';
import { canonSize, lookupGauge, type GaugeEntry } from '@/lib/domain';

// GET /api/gauge/lookup?shape=PEAR&L=5&W=3
// Exact match on the canonical size (so "3x5", "5.0X3" and "5.00X3.00" are the same stone), otherwise the nearest entry:
// by diameter for round, by area for fancy shapes. Same rules as the in-browser `lookupGauge`.
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const shape = (searchParams.get('shape') || '').toUpperCase().trim();
    const L = parseFloat(searchParams.get('L') ?? '');
    const W = parseFloat(searchParams.get('W') ?? '');
    const hasW = Number.isFinite(W);
    if (!shape || !Number.isFinite(L)) return NextResponse.json({ message: 'shape and L are required' }, { status: 400 });

    await connectDB();
    const round = shape === 'ROUND';
    const entries = await DiamondGauge.find({ type: round ? 'ROUND' : 'FANCY' }).lean() as unknown as GaugeEntry[];
    const hit = lookupGauge(entries, shape, L, hasW ? W : null);
    if (!hit) {
      return NextResponse.json({ message: round ? 'No round gauge entries found' : `No fancy gauge entries found for shape ${shape}` }, { status: 404 });
    }
    const sizeStr = canonSize(shape, hasW ? `${L}X${W}` : String(L));
    return NextResponse.json({ shape, sizeStr, caratPerStone: hit.caratPerStone, avgRatePerCt: hit.avgRatePerCt, isExact: hit.isExact, matchedSizeStr: hit.matchedSizeStr });
  } catch (err) {
    return fail(err);
  }
}
