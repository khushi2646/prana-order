import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import { connectDiamondLedger } from '@/lib/mongodb';
import DiamondGauge from '@/models/DiamondGauge';
import { buildStock, stockKey, type LedgerEntry } from '@/lib/domain';

// ── GET /api/gauge/substitutes?shape=ROUND&L=1.30&W=&requiredPcs=20 ──────────

export async function GET(request: NextRequest) {
  try {
    await connectDB();

    const { searchParams } = request.nextUrl;
    const shape       = (searchParams.get('shape') || '').toUpperCase();
    const L           = parseFloat(searchParams.get('L') ?? '');
    const W           = parseFloat(searchParams.get('W') ?? '');
    const hasW        = Number.isFinite(W);
    const requiredPcs = parseInt(searchParams.get('requiredPcs') ?? '0', 10) || 0;

    if (!shape || !Number.isFinite(L)) {
      return NextResponse.json({ message: 'shape and L are required' }, { status: 400 });
    }

    // Determine tolerance (or bail with no substitutes)
    let tolerance: number;
    if (shape === 'ROUND') {
      if (L < 3) return NextResponse.json({ substitutes: [] });
      tolerance = L <= 6 ? 0.1 : 0.3;
    } else {
      if (L < 4) return NextResponse.json({ substitutes: [] });
      tolerance = L <= 6 ? 0.1 : 0.3;
    }

    // Fetch candidates from gauge
    const candidates = await DiamondGauge.find(
      shape === 'ROUND'
        ? { type: 'ROUND' as const, L: { $gte: L - tolerance, $lte: L + tolerance } }
        : { type: 'FANCY' as const, shape, L: { $gte: L - tolerance, $lte: L + tolerance } }
    );

    // Load ledger
    interface LedgerDoc { _id: string; entries?: LedgerEntry[] }
    const dlConn    = await connectDiamondLedger();
    const ledgerDoc = await dlConn.collection<LedgerDoc>('data').findOne({ _id: 'ledger' });
    const entries: LedgerEntry[] = ledgerDoc?.entries || [];

    // Stock is matched on shape + canonical size + colour (stockKey), so "1.3", "1.30" and "1.30X1.30" are one stone.
    const stock = buildStock(entries);
    const substitutes = candidates
      .map(c => ({
        sizeStr:        c.sizeStr,
        caratPerStone:  c.caratPerStone,
        availableStock: stock.get(stockKey(c.shape, c.sizeStr, 'WHITE'))?.netPcs ?? 0,
      }))
      .filter(s => s.availableStock >= requiredPcs);

    return NextResponse.json({ substitutes });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}
