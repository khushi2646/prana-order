import { NextRequest } from 'next/server';
import connectDB from '@/lib/mongodb';
import Product from '@/models/Product';
import { fail, jsonCached } from '@/lib/http';

// GET /api/products/index — every product as a light row (no stone lines, versions or history).
// One request powers the catalogue grid, search, pickers and order thumbnails.
export async function GET(request: NextRequest) {
  try {
    await connectDB();
    const rows = await Product.aggregate([
      { $sort: { createdAt: -1 } },
      { $project: {
        designNumber: 1, category: 1, categoryCode: 1, style: 1, styleCode: 1, queueCode: 1, size: 1,
        cadImageUrl: 1, referenceImageUrl: 1, goldWeights: 1, status: 1, styles: 1, distinctiveness: 1, lookSize: 1,
        totalDiamondWeight: 1, totalDiamondPcs: 1, totalColourStoneWeight: 1, totalColourstonePcs: 1,
        createdAt: 1, updatedAt: 1,
        versionCount:   { $size: { $ifNull: ['$versions', []] } },
        stoneLineCount: { $size: { $ifNull: ['$stoneLines', []] } },
        runCount:       { $size: { $ifNull: ['$manufacturingRuns', []] } },
        linkCount:      { $size: { $ifNull: ['$linkedProducts', []] } },
      } },
    ]);
    return jsonCached(request, rows);
  } catch (err) { return fail(err); }
}
