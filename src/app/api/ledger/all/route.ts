import { NextRequest, NextResponse } from 'next/server';
import { requirePassword } from '@/lib/http';
import { connectDiamondLedger } from '@/lib/mongodb';
import mongoose from 'mongoose';

interface LedgerDoc {
  _id: string;
  entries?: unknown[];
}

// ── DELETE /api/ledger/all ────────────────────────────────────────────────────

export async function DELETE(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({})) as { password?: string };
    const denied = requirePassword(body.password);
    if (denied) return denied;
    const dlConn: mongoose.Connection = await connectDiamondLedger();
    await dlConn.collection<LedgerDoc>('data').updateOne(
      { _id: 'ledger' },
      { $set: { entries: [] } },
      { upsert: true },
    );

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}
