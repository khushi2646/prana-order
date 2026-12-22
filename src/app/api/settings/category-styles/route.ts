import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import Settings from '@/models/Settings';
import Product from '@/models/Product';

const DEFAULT_CATEGORY_STYLES: Record<string, string[]> = {
  Ring: ['Solitaire','Solitaire-with-accents','Three-stone','Two-stone (toi-et-moi)','Halo','Hidden-halo','Bypass','Cluster','Eternity','Half-eternity','Plain band','Cocktail/statement','Stackable','Illusion-set'],
  Earrings: ['Solitaire stud','Halo stud','Cluster stud','Hoop','Huggie','Drop','Dangle','Jhumka','Chandbali','Ear-cuff','Climber'],
  Pendant: ['Solitaire','Halo','Cluster','Motif (heart/evil-eye/initial)','Bar','Geometric','Convertible','Pendant-only','With-chain','Tassel'],
  Necklace: ['Station','Riviera/line','Multi-line/layered','Choker/collar','Lariat/Y'],
  Bracelet: ['Tennis','Station','Bangle','Cuff','Link/chain','Charm','Bar','Adjustable/bolo'],
  'Pendant Earrings': [],
  'Necklace Earrings': [],
  'Chain Pendant': ['Hanging Pieces','Attached Pieces','With Colourstone','Gold Links','Station Chain','Lariat','Mangalsutra'],
};

async function load() {
  let doc = await Settings.findOne({ key: 'categoryStyles' });
  if (!doc) doc = new Settings({ key: 'categoryStyles', value: {} });
  const stored = (doc.value as Record<string, string[]> | undefined) ?? {};
  return { doc, stored, merged: { ...DEFAULT_CATEGORY_STYLES, ...stored } as Record<string, string[]> };
}

/** How many products in each category carry each style tag: { [category]: { [style]: count } }. */
async function usage(): Promise<Record<string, Record<string, number>>> {
  const rows = await Product.aggregate<{ _id: { c: string; s: string }; n: number }>([
    { $match: { 'styles.0': { $exists: true } } }, { $unwind: '$styles' },
    { $group: { _id: { c: '$category', s: '$styles' }, n: { $sum: 1 } } },
  ]);
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) (out[r._id.c ?? ''] ??= {})[r._id.s] = r.n;
  return out;
}

// GET /api/settings/category-styles            -> { styles }
// GET /api/settings/category-styles?usage=1    -> { styles, usage }
export async function GET(request: NextRequest) {
  try {
    await connectDB();
    const { merged } = await load();
    if (request.nextUrl.searchParams.get('usage')) return NextResponse.json({ styles: merged, usage: await usage() });
    return NextResponse.json({ styles: merged });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}

// POST /api/settings/category-styles { category, style, action: 'add' | 'remove' | 'rename', newStyle? }
//   rename: renames the style in the list AND on every product of that category that uses it
//   remove: removes it from the list AND takes it off every product of that category
// Response: { styles, usage, affected } (affected = number of products changed)
export async function POST(request: NextRequest) {
  try {
    await connectDB();
    const body = await request.json() as { category?: string; style?: string; action?: string; newStyle?: string };
    const category = body.category?.trim(), style = body.style?.trim(), action = body.action;
    const newStyle = body.newStyle?.trim();

    if (!category || !style || !action) return NextResponse.json({ message: 'category, style and action are required' }, { status: 400 });
    if (!['add', 'remove', 'rename'].includes(action)) return NextResponse.json({ message: 'action must be "add", "remove" or "rename"' }, { status: 400 });

    const { doc, stored, merged } = await load();
    const list = [...(merged[category] ?? [])];
    let affected = 0;

    if (action === 'add') {
      if (!list.some(s => s.toLowerCase() === style.toLowerCase())) list.push(style);
    } else if (action === 'remove') {
      const idx = list.indexOf(style);
      if (idx !== -1) list.splice(idx, 1);
      const res = await Product.updateMany({ category, styles: style }, { $pull: { styles: style } });
      affected = res.modifiedCount;
    } else {
      if (!newStyle) return NextResponse.json({ message: 'Enter the new name' }, { status: 400 });
      if (newStyle !== style && list.some(s => s.toLowerCase() === newStyle.toLowerCase() && s !== style)) {
        return NextResponse.json({ message: `“${newStyle}” already exists in ${category}` }, { status: 409 });
      }
      const idx = list.indexOf(style);
      if (idx !== -1) list[idx] = newStyle; else list.push(newStyle);
      if (newStyle !== style) {
        const res = await Product.updateMany({ category, styles: style }, { $set: { 'styles.$': newStyle } });
        affected = res.modifiedCount;
      }
    }

    stored[category] = list;
    doc.value = stored;
    doc.markModified('value');
    await doc.save();

    return NextResponse.json({ styles: { ...DEFAULT_CATEGORY_STYLES, ...stored }, usage: await usage(), affected });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Bad request';
    return NextResponse.json({ message }, { status: 400 });
  }
}
