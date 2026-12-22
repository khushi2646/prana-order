import { NextRequest, NextResponse, after } from 'next/server';
import { fail, jsonCached } from '@/lib/http';
import connectDB from '@/lib/mongodb';
import DiamondGauge from '@/models/DiamondGauge';
import { backfillProductsForGauge, gaugeKey, normalizeGaugeInput } from '@/lib/gaugeUtils';

// GET /api/gauge -> every gauge entry
export async function GET(request: NextRequest) {
  try {
    await connectDB();
    const entries = await DiamondGauge.find().lean();
    return jsonCached(request, entries);
  } catch (err) {
    return fail(err);
  }
}

// POST /api/gauge { type, shape, L, W, caratPerStone, avgRatePerCt }
// The size is stored in canonical form (two decimals, longer side first, round = one diameter) and L ≥ W,
// whatever order the sides were typed in. A second entry for the same shape + size is refused (409).
export async function POST(request: NextRequest) {
  try {
    const input = normalizeGaugeInput(await request.json());
    if ('error' in input) return NextResponse.json({ message: input.error }, { status: 400 });

    await connectDB();
    // Old rows are not migrated, so compare canonical forms in code rather than by exact text.
    const sameShape = await DiamondGauge.find({ type: input.type }).select('shape sizeStr').lean();
    const key = gaugeKey(input.shape, input.sizeStr);
    if (sameShape.some(e => gaugeKey(e.shape, e.sizeStr) === key)) {
      return NextResponse.json({ message: `${input.shape} ${input.sizeStr} is already in the gauge` }, { status: 409 });
    }

    const entry = await DiamondGauge.create(input);

    // In the background: bring existing product stone lines of this size in line with the new weight.
    after(() => backfillProductsForGauge(input.shape, input.sizeStr, input.caratPerStone).catch(err =>
      console.error('[gauge POST] backfill failed:', err),
    ));

    return NextResponse.json(entry, { status: 201 });
  } catch (err) {
    return fail(err, 400);
  }
}
