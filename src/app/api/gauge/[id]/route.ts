import { NextRequest, NextResponse, after } from 'next/server';
import { isValidObjectId } from 'mongoose';
import { fail } from '@/lib/http';
import connectDB from '@/lib/mongodb';
import DiamondGauge from '@/models/DiamondGauge';
import { backfillProductsForGauge } from '@/lib/gaugeUtils';

type Ctx = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ message: 'That gauge entry no longer exists' }, { status: 404 });

/**
 * Change the weight and/or the rate of one entry. Only the fields present in the body are touched
 * (PUT from the old screen always sends both). When the carat per stone changes, product stone-line
 * weights for that shape + size are recalculated in the background.
 */
async function update(request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    if (!isValidObjectId(id)) return notFound();
    const body = await request.json() as { caratPerStone?: unknown; avgRatePerCt?: unknown };
    const set: { caratPerStone?: number; avgRatePerCt?: number | null } = {};

    if (body.caratPerStone !== undefined) {
      const carat = typeof body.caratPerStone === 'number' ? body.caratPerStone : parseFloat(String(body.caratPerStone));
      if (!Number.isFinite(carat) || carat <= 0) return NextResponse.json({ message: 'Carat per stone must be a number above zero' }, { status: 400 });
      set.caratPerStone = carat;
    }
    if (body.avgRatePerCt !== undefined) {
      const raw = body.avgRatePerCt;
      const rate = raw == null || raw === '' ? null : typeof raw === 'number' ? raw : parseFloat(String(raw));
      if (rate != null && (!Number.isFinite(rate) || rate < 0)) return NextResponse.json({ message: 'Rate per carat must be a number' }, { status: 400 });
      set.avgRatePerCt = rate;
    }
    if (!Object.keys(set).length) return NextResponse.json({ message: 'Nothing to change' }, { status: 400 });

    await connectDB();
    const before = await DiamondGauge.findByIdAndUpdate(id, { $set: set }, { returnDocument: 'before', runValidators: true }).lean();
    if (!before) return notFound();
    const entry = { ...before, ...set };

    const weightChanged = set.caratPerStone !== undefined && set.caratPerStone !== before.caratPerStone;
    if (weightChanged) {
      after(() => backfillProductsForGauge(entry.shape, entry.sizeStr, entry.caratPerStone).catch(err =>
        console.error('[gauge update] backfill failed:', err),
      ));
    }
    return NextResponse.json({ ...entry, weightChanged });
  } catch (err) {
    return fail(err, 400);
  }
}

// PUT / PATCH /api/gauge/[id] { caratPerStone?, avgRatePerCt? }
export { update as PUT, update as PATCH };

// DELETE /api/gauge/[id] -> the deleted entry (so the screen can offer Undo). Product weights are left as they are.
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    if (!isValidObjectId(id)) return notFound();
    await connectDB();
    const entry = await DiamondGauge.findByIdAndDelete(id).lean();
    if (!entry) return notFound();
    return NextResponse.json(entry);
  } catch (err) {
    return fail(err);
  }
}
