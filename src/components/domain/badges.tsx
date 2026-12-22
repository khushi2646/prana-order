'use client';
import { AlertCircle, CalendarClock, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/kit';
import { STATUS_TONE, daysFromToday, fmtDateShort, isOrderClosed, stageMeta, type Order } from '@/lib/domain';

export function StageBadge({ stage, short = true, className }: { stage?: string; short?: boolean; className?: string }) {
  const m = stageMeta(stage);
  return <Badge tone={m.tone} dot className={className}>{short ? m.short : m.label}</Badge>;
}
export function StatusBadge({ status, className }: { status?: string; className?: string }) {
  return <Badge tone={STATUS_TONE[status ?? ''] ?? 'neutral'} className={className}>{status || 'Pending'}</Badge>;
}
export function OrderTypeBadge({ type }: { type: 'stock' | 'customer' }) {
  return <Badge tone={type === 'customer' ? 'brand' : 'neutral'}>{type === 'customer' ? 'Customer' : 'Stock'}</Badge>;
}
export function UrgentBadge() { return <Badge tone="danger" dot>Urgent</Badge>; }
export function ClosedBadge() { return <Badge tone="ok"><CheckCircle2 className="h-3 w-3" />Closed</Badge>; }

/** "12 Jan · 5 days left" / "3 days overdue" (red) / "Due today". For closed orders shows just the date. */
export function dueText(deliveryDate?: string | null): { text: string; late: boolean; today: boolean } | null {
  const n = daysFromToday(deliveryDate); if (n == null) return null;
  if (n < 0) return { text: `${-n} ${n === -1 ? 'day' : 'days'} overdue`, late: true, today: false };
  if (n === 0) return { text: 'Due today', late: false, today: true };
  return { text: `${n} ${n === 1 ? 'day' : 'days'} left`, late: false, today: false };
}
export function DueLabel({ order, className, showDate = true }: { order: Pick<Order, 'deliveryDate' | 'products' | 'status'>; className?: string; showDate?: boolean }) {
  if (!order.deliveryDate) return <span className={cn('text-sm text-ink-3', className)}>No delivery date</span>;
  const closed = isOrderClosed(order);
  const d = closed ? null : dueText(order.deliveryDate);
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-sm', d?.late ? 'font-semibold text-danger' : d?.today ? 'font-semibold text-warn' : 'text-ink-2', className)}>
      {d?.late ? <AlertCircle className="h-3.5 w-3.5" /> : <CalendarClock className="h-3.5 w-3.5 text-ink-3" />}
      {showDate && <span className="num">{fmtDateShort(order.deliveryDate)}</span>}
      {d && <><span className="text-ink-3">{showDate ? '·' : ''}</span><span className="num">{d.text}</span></>}
    </span>
  );
}
