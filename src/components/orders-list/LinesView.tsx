'use client';
import { Fragment } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Flame, Shapes } from 'lucide-react';
import { prefetchOrder } from '@/lib/client';
import { Badge, Button, Card, EmptyState, toneDot } from '@/components/kit';
import { Table, TableBody, TableHeader, TableRow } from '@/components/ui/table';
import { ClosedBadge, Thumb } from '@/components/domain';
import { cn } from '@/lib/cn';
import { fmtNum, isOrderClosed, plural, stageMeta } from '@/lib/domain';
import { useOrderActions } from './actions';
import { lineSub, lineTitle, stonePieces, type Line, type LineGroup } from './query';
import { AdvanceButton, DueCell, GroupRow, StageMenu, Td, Th, goldText } from './parts';

function Title({ l }: { l: Line }) {
  const sub = lineSub(l);
  return (
    <span className="block min-w-0">
      <span className="flex items-center gap-1.5">
        <span className="code truncate font-semibold text-ink">{lineTitle(l.p)}</span>
        {l.p.isVendorProduct && <Badge tone="violet">Vendor</Badge>}
        {l.p.isNewProduct && !l.p.productRef && <Badge tone="warn">Details incomplete</Badge>}
      </span>
      <span className="block max-w-[260px] truncate text-xs text-ink-3">{sub || '—'}</span>
    </span>
  );
}
const Urgent = () => <Flame className="h-3.5 w-3.5 shrink-0 fill-danger/25 text-danger" aria-label="Urgent" />;

/** Every order line as its own row: what is being made, for whom, how many, in which gold, and where it is in production. */
function GroupLabel({ g }: { g: LineGroup }) {
  const dot = g.stage ? toneDot(stageMeta(g.stage).tone) : g.bucket === 'overdue' ? 'bg-danger' : g.bucket === 'today' ? 'bg-warn' : '';
  return (
    <span className="flex items-center gap-2 text-xs font-medium text-ink-2">
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dot)} />}
      <span className={cn(g.bucket === 'overdue' && 'text-danger', g.bucket === 'today' && 'text-warn')}>{g.label}</span>
      <span className="num font-normal text-ink-3">{plural(g.rows.length, 'product')} · {plural(g.rows.reduce((n, l) => n + (l.p.quantity || 1), 0), 'piece')}</span>
    </span>
  );
}

export function LinesView({ groups, total, onClear }: { groups: LineGroup[]; total: number; onClear: () => void }) {
  const lines = groups.flatMap(g => g.rows);
  const grouped = groups.some(g => g.label);
  const router = useRouter();
  const { moveLine } = useOrderActions();
  const open = (l: Line) => router.push(`/orders/${l.order._id}`);

  if (!lines.length) {
    return (
      <Card pad={false}>
        {total === 0
          ? <EmptyState icon={<Shapes />} title="No products on order" description="Products appear here once they are added to an order." />
          : <EmptyState icon={<Shapes />} title="No products match" description="Try a different search or remove a filter." action={<Button onClick={onClear}>Clear filters</Button>} />}
      </Card>
    );
  }

  return (
    <>
      <Card pad={false} className="hidden overflow-hidden lg:block">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent"><Th className="w-[1%]" aria-label="Image" /><Th>Product</Th><Th>Order</Th><Th>Customer</Th><Th className="w-[1%] text-right">Qty</Th><Th>Gold</Th><Th className="w-[1%] text-right">Stones</Th><Th className="w-[1%]">Stage</Th><Th className="w-[1%]">Delivery</Th></TableRow>
            </TableHeader>
            <TableBody>
              {groups.map(g => (
                <Fragment key={g.key}>
                  {grouped && <GroupRow colSpan={9} data-group={g.key}><GroupLabel g={g} /></GroupRow>}
                  {g.rows.map(l => {
                const pcs = stonePieces(l.p);
                return (
                  <TableRow key={l.key} data-line={l.key} onClick={() => open(l)} onMouseEnter={() => prefetchOrder(l.order._id)} className="cursor-pointer">
                    <Td className="pr-0"><Thumb src={l.image} size={96} className="h-9 w-9 rounded-md border border-line" /></Td>
                    <Td><Title l={l} /></Td>
                    <Td>
                      <span className="flex items-center gap-1 whitespace-nowrap">
                        <Link href={`/orders/${l.order._id}`} onClick={e => e.stopPropagation()} className="code font-medium text-ink underline-offset-2 hover:underline">{l.order.orderId}</Link>
                        {l.order.isUrgent && <Urgent />}
                        {isOrderClosed(l.order) && <ClosedBadge />}
                      </span>
                    </Td>
                    <Td><span className="block max-w-[200px] truncate text-ink-2">{l.order.customerName}</span></Td>
                    <Td className="num text-right font-medium">{l.p.quantity}</Td>
                    <Td className="whitespace-nowrap text-ink-2 capitalize">{goldText(l.p) || <span className="text-ink-3">—</span>}</Td>
                    <Td className="num text-right text-ink-2">{pcs ? fmtNum(pcs) : <span className="text-ink-3">—</span>}</Td>
                    <Td>
                      <span className="flex items-center gap-1">
                        <StageMenu stage={l.p.stage} onChange={s => void moveLine(l.order, l.index, s)} />
                        <AdvanceButton stage={l.p.stage} onChange={s => void moveLine(l.order, l.index, s)} />
                      </span>
                    </Td>
                    <Td><DueCell order={l.order} /></Td>
                  </TableRow>
                );
              })}
                </Fragment>
              ))}
            </TableBody>
          </Table>
      </Card>

      <Card pad={false} className="overflow-hidden lg:hidden">
        {groups.map(g => (
          <Fragment key={g.key}>
            {grouped && <div className="flex h-7 items-center border-b bg-muted/50 px-3"><GroupLabel g={g} /></div>}
            <ul>
        {g.rows.map(l => (
          <li key={l.key} data-line={l.key} onClick={() => open(l)} onTouchStart={() => prefetchOrder(l.order._id)} className="flex cursor-pointer gap-3 border-b border-line p-3 last:border-b-0 active:bg-sunken">
            <Thumb src={l.image} size={128} className="h-14 w-14 rounded-md border border-line" />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <Title l={l} />
                <span className="num shrink-0 text-sm font-medium text-ink-2">× {l.p.quantity}</span>
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs">
                <span className="code font-medium text-ink">{l.order.orderId}</span>
                <span className="truncate text-ink-3">{l.order.customerName}</span>
                {l.order.isUrgent && <Urgent />}
                {isOrderClosed(l.order) && <ClosedBadge />}
              </p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                  <StageMenu stage={l.p.stage} onChange={s => void moveLine(l.order, l.index, s)} />
                  <AdvanceButton stage={l.p.stage} onChange={s => void moveLine(l.order, l.index, s)} />
                </span>
                <DueCell order={l.order} align="right" />
              </div>
            </div>
          </li>
        ))}
            </ul>
          </Fragment>
        ))}
      </Card>
    </>
  );
}
