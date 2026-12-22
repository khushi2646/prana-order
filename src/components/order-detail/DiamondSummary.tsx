'use client';
import { Copy, Gem } from 'lucide-react';
import { Button, Card, SectionTitle, toast } from '@/components/ui';
import type { DiamondRow } from './lib';

/** Stone requirement across the order's live products, one row per shape + size + colour. */
export function DiamondSummary({ rows }: { rows: DiamondRow[] }) {
  const total = rows.reduce((n, r) => n + r.totalPieces, 0);
  const copy = async () => {
    const text = [['Shape', 'Size', 'Colour', 'Total pcs', 'Used in'], ...rows.map(r => [r.shape, r.size, r.colour, r.totalPieces, r.refs.map(x => `${x.code} (${x.pieces})`).join(', ')])].map(r => r.join('\t')).join('\n');
    try { await navigator.clipboard.writeText(text); toast.success('Diamond summary copied'); } catch { toast.error('Could not copy'); }
  };
  return (
    <Card pad={false}>
      <div className="px-4 pt-4">
        <SectionTitle count={rows.length || undefined} action={rows.length > 0 ? <Button size="sm" variant="ghost" icon={<Copy className="h-3.5 w-3.5" />} onClick={copy}>Copy</Button> : undefined}>Diamond summary</SectionTitle>
      </div>
      {rows.length === 0 ? (
        <p className="flex items-center gap-2 px-4 pb-4 text-sm text-ink-3"><Gem className="h-4 w-4" />No diamond requirements yet. They appear here once products with stone lines are on the order.</p>
      ) : (
        <div className="overflow-x-auto border-t border-line">
          <table className="table min-w-[560px]">
            <thead><tr><th>Shape</th><th>Size</th><th>Colour</th><th className="r">Total pcs</th><th>Used in</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.key}>
                  <td className="font-medium">{r.shape || '—'}</td>
                  <td className="num">{r.size || '—'}</td>
                  <td className="!text-ink-2">{r.colour || '—'}</td>
                  <td className="r font-semibold">{r.totalPieces}</td>
                  <td className="!text-ink-2">{r.refs.length ? r.refs.map((x, i) => <span key={i}>{i > 0 && ', '}<span className="code">{x.code}</span> <span className="num text-ink-3">({x.pieces} pcs)</span></span>) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={3} className="!border-b-0 !border-t border-line text-xs !text-ink-3">Total across {rows.length} {rows.length === 1 ? 'size' : 'sizes'}</td><td className="r !border-b-0 !border-t border-line font-semibold">{total}</td><td className="!border-b-0 !border-t border-line" /></tr></tfoot>
          </table>
        </div>
      )}
    </Card>
  );
}
