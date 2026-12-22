'use client';
import Link from 'next/link';
import { ArrowUpRight, Check, Copy, Gem } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtNum, type StockGroup } from '@/lib/domain';
import { Button, Card, toast } from '@/components/kit';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

import { coverOf, type DiamondRow } from './lib';
import { PanelHead } from './panel';

/** Stone requirement across the order's live products, one row per shape + size + colour, against what is in stock. */
export function DiamondSummary({ rows, stock, stockHref, closed }: { rows: DiamondRow[]; stock: Map<string, StockGroup>; stockHref: string; closed?: boolean }) {
  const total = rows.reduce((n, r) => n + r.totalPieces, 0);
  const list = rows.map(r => ({ ...r, cover: coverOf(r.openPieces, r.key, stock) }));
  const short = list.reduce((n, r) => n + r.cover.short, 0);
  const copy = async () => {
    const text = [['Shape', 'Size', 'Colour', 'Total pcs', 'In stock', 'Short', 'Used in'],
      ...list.map(r => [r.shape, r.size, r.colour, r.totalPieces, r.cover.have, r.cover.short, r.refs.map(x => `${x.code} (${x.pieces})`).join(', ')])].map(r => r.join('\t')).join('\n');
    try { await navigator.clipboard.writeText(text); toast.success('Diamond summary copied'); } catch { toast.error('Could not copy'); }
  };
  return (
    <Card pad={false} className="overflow-hidden">
      <PanelHead title="Diamond summary" note={rows.length ? <span className="max-sm:hidden">{fmtNum(total)} pcs · {rows.length} {rows.length === 1 ? 'size' : 'sizes'}</span> : undefined}>
        {rows.length > 0 && <Button size="sm" variant="ghost" icon={<Copy className="h-3.5 w-3.5" />} onClick={copy}>Copy</Button>}
        <Link href={stockHref} className="flex h-7 items-center gap-0.5 rounded-md px-2 text-xs font-medium text-ink-3 hover:bg-sunken hover:text-ink">Stock check<ArrowUpRight className="h-3.5 w-3.5" /></Link>
      </PanelHead>
      {rows.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-4 text-sm text-ink-3"><Gem className="h-4 w-4 shrink-0" />No diamond requirements yet. They appear here once products with stone lines are on the order.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent [&>th]:h-8 [&>th]:text-right [&>th]:text-xs [&>th]:font-normal [&>th]:text-ink-3">
              <TableHead className="pl-4 text-left!">Stone</TableHead><TableHead>Needed</TableHead><TableHead>In stock</TableHead><TableHead className="w-24">Short</TableHead><TableHead className="px-4 text-left! max-md:hidden">Used in</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map(r => (
              <TableRow key={r.key} className="h-10 border-line/70 text-right hover:bg-transparent">
                <TableCell className="pl-4 text-left">
                  <span className="font-medium text-ink">{r.shape || '—'}</span> <span className="code text-ink">{r.size}</span>{r.colour !== 'WHITE' && <span className="text-ink-3"> · {r.colour}</span>}
                  <span className="block truncate text-xs text-ink-3 md:hidden">{r.refs.map(x => `${x.code} (${x.pieces})`).join(', ')}</span>
                </TableCell>
                <TableCell className="num font-semibold text-ink">{fmtNum(r.totalPieces)}</TableCell>
                <TableCell className={cn('num', r.cover.short > 0 ? 'text-danger' : 'text-ink-2')}>{fmtNum(r.cover.have)}</TableCell>
                <TableCell className="num">
                  {!r.openPieces ? <span className="text-ink-3">—</span>
                    : r.cover.short > 0 ? <span className="font-semibold text-danger">{fmtNum(r.cover.short)}</span>
                    : <Check className="ml-auto h-3.5 w-3.5 text-ok" aria-label="In stock" />}
                </TableCell>
                <TableCell className="whitespace-normal px-4 text-left text-ink-2 max-md:hidden">{r.refs.length ? r.refs.map((x, i) => <span key={i}>{i > 0 && ', '}<span className="code">{x.code}</span> <span className="num text-ink-3">({x.pieces})</span></span>) : '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {rows.length > 0 && (
        <p className="border-t border-line px-4 py-2 text-xs text-ink-3">
          {closed ? 'The order is closed, so nothing more is needed from stock.'
            : short > 0 ? <><span className="num font-semibold text-danger">{fmtNum(short)} pcs short.</span> Stock is what the ledger holds now; products already received are not counted.</>
            : 'Stock covers every stone on this order. Stock is what the ledger holds now; products already received are not counted.'}
        </p>
      )}
    </Card>
  );
}
