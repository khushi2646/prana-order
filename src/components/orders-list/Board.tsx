'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Crosshair, EyeOff, ExternalLink, Flame, MoreHorizontal, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchOrder } from '@/lib/client';
import { STAGES, isOrderClosed, type Order, type Stage } from '@/lib/domain';
import { Button, Card, IconButton, Menu, Skeleton, toneDot, type MenuItem } from '@/components/kit';
import { Thumb } from '@/components/domain';
import { useOrderActions, type OrderActions } from './actions';
import { isLate, lineSub, lineTitle, type Line } from './query';
import { AdvanceButton, DueInline, goldText } from './parts';

/** Height that fills the window below the element, so each column can scroll on its own. */
function useFillHeight() {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    // On a phone the tab bar sits over the bottom 56px of the window.
    const calc = () => { const el = ref.current; if (el) setHeight(Math.max(340, Math.round(window.innerHeight - el.getBoundingClientRect().top - (window.innerWidth < 768 ? 68 : 16)))); };
    calc();
    window.addEventListener('resize', calc);
    const ro = new ResizeObserver(calc);
    if (ref.current?.parentElement) ro.observe(ref.current.parentElement);
    return () => { window.removeEventListener('resize', calc); ro.disconnect(); };
  }, []);
  return { ref, height };
}

const short = (s: string, n = 26) => (s.length > n ? `${s.slice(0, n)}…` : s);

function BoardCard({ l, onDragStart, onDragEnd, dragging, dim, focused, onFocus, actions: { moveLine, removeLine, setOffBoard } }:
  { l: Line; onDragStart: () => void; onDragEnd: () => void; dragging: boolean; dim: boolean; focused: boolean; onFocus: (orderId: string | null) => void; actions: OrderActions }) {
  const router = useRouter();
  const late = isLate(l.order);
  const closed = isOrderClosed(l.order);
  const title = short(lineTitle(l.p));
  const detail = [l.p.isVendorProduct ? 'Vendor piece' : '', goldText(l.p), l.p.isVendorProduct ? '' : lineSub(l)].filter(Boolean).join(' · ');
  const items: MenuItem[] = [
    ...STAGES.map(s => ({
      label: s.value === l.p.stage ? s.label : `Move to ${s.label}`, active: s.value === l.p.stage,
      icon: <span className={cn('h-2 w-2 shrink-0 rounded-full', toneDot(s.tone))} />,
      onSelect: () => { if (s.value !== l.p.stage) void moveLine(l.order, l.index, s.value); },
    })),
    { label: 'Open order', icon: <ExternalLink />, separatorBefore: true, onSelect: () => router.push(`/orders/${l.order._id}`) },
    { label: focused ? 'Stop highlighting this order' : `Highlight ${l.order.orderId}`, icon: <Crosshair />, onSelect: () => onFocus(focused ? null : l.order.orderId) },
    ...(closed ? [{ label: 'Clear from board', icon: <EyeOff />, onSelect: () => void setOffBoard([l.order], true) }] : []),
    { label: 'Remove from order', icon: <Trash2 />, danger: true, separatorBefore: true, onSelect: () => void removeLine(l.order, l.index) },
  ];
  return (
    <Card pad={false} draggable
      onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.key); onDragStart(); }}
      onDragEnd={onDragEnd}
      onClick={() => router.push(`/orders/${l.order._id}`)} onMouseEnter={() => prefetchOrder(l.order._id)}
      data-card={l.key} data-late={late ? '1' : undefined} data-closed={closed ? '1' : undefined}
      className={cn('group relative cursor-grab overflow-hidden rounded-md transition-[box-shadow,opacity,border-color] hover:border-line-strong hover:shadow-lift active:cursor-grabbing',
        dragging && 'opacity-40', dim && 'opacity-30 hover:opacity-100', focused && 'border-ink-3')}>
      {late && <span className="absolute inset-y-0 left-0 w-0.5 bg-danger" aria-hidden />}
      <div className="flex gap-2.5 p-2">
        <Thumb src={l.image} size={160} className="h-16 w-16 rounded border border-line" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1">
            <span className={cn('truncate text-sm font-semibold text-ink', !l.p.isVendorProduct && 'code')} title={lineTitle(l.p)}>{title}</span>
            {l.order.isUrgent && <Flame className="h-3.5 w-3.5 shrink-0 fill-danger/25 text-danger" aria-label="Urgent" />}
            <span className="num ml-auto shrink-0 pl-1 text-xs font-medium text-ink-2" title="Quantity">× {l.p.quantity}</span>
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs">
            <Link href={`/orders/${l.order._id}`} onClick={e => e.stopPropagation()} draggable={false} className="code shrink-0 font-medium text-ink underline-offset-2 hover:underline">{l.order.orderId}</Link>
            <span className="truncate text-ink-3">{l.order.customerName}</span>
          </p>
          <p className="mt-0.5 truncate text-xs text-ink-3" title={detail}>{detail || '—'}</p>
        </div>
      </div>
      <div className="flex h-8 items-center gap-0.5 border-t border-line pl-2.5 pr-1">
        {closed
          ? <span className="flex min-w-0 flex-1 items-center gap-1 text-xs font-medium text-ok"><CheckCircle2 className="h-3.5 w-3.5 shrink-0" /><span className="truncate">Order closed</span></span>
          : <DueInline order={l.order} className="min-w-0 flex-1" />}
        {closed && (
          <Button variant="ghost" size="xs" data-clear onClick={e => { e.stopPropagation(); void setOffBoard([l.order], true); }} title={`Clear ${l.order.orderId} from the board. The order stays in the list under Closed.`}>Clear</Button>
        )}
        <AdvanceButton stage={l.p.stage} onChange={s => void moveLine(l.order, l.index, s)} />
        <Menu items={items} trigger={() => (
          <IconButton size="xs" label="Move or more" aria-label={`Move ${title} of ${l.order.orderId}, or more actions`} data-card-menu className="shrink-0 text-muted-foreground">
            <MoreHorizontal className="size-4" />
          </IconButton>
        )} />
      </div>
    </Card>
  );
}

/**
 * Production board: one column per stage, one card per order line, late cards first.
 * Closed orders stay in Order Received until someone clears them by hand ("Clear" on a card, "Clear all" on the column).
 * Drag a card to another column, press the arrow to send it to the next stage, or pick any stage from its menu (the way to do it on a phone).
 */
export function Board({ lines, loading, focus, onFocus }: { lines: Line[]; loading: boolean; focus: string; onFocus: (orderId: string | null) => void }) {
  const { ref, height } = useFillHeight();
  const actions = useOrderActions();
  const { moveLine, clearBoard } = actions;
  const [drag, setDrag] = useState<Line | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const focusOn = !!focus && lines.some(l => l.order.orderId === focus);

  const drop = (stage: Stage) => {
    const l = drag; setDrag(null); setOver(null);
    if (l && l.p.stage !== stage) void moveLine(l.order, l.index, stage);
  };
  const columns = STAGES.map(st => ({ st, cards: lines.filter(l => l.p.stage === st.value) }));

  return (
    <>
      {/* Phone: jump straight to a column */}
      <div className="-mx-4 mb-2 flex gap-1 overflow-x-auto px-4 md:hidden">
        {columns.map(({ st, cards }) => (
          <Button key={st.value} size="sm" className="shrink-0 gap-1.5 px-2 text-xs text-ink-2"
            onClick={() => ref.current?.querySelector(`[data-stage="${st.value}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })}>
            <span className={cn('size-1.5 rounded-full', toneDot(st.tone))} />{st.short}<span className="num font-normal text-muted-foreground">{loading ? '' : cards.length}</span>
          </Button>
        ))}
      </div>
      <div ref={ref} style={{ height }} className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 md:mx-0 md:snap-none md:px-0">
        {columns.map(({ st, cards }) => {
          const target = drag != null && drag.p.stage !== st.value;
          const lateN = cards.filter(l => isLate(l.order)).length;
          const closedOrders = st.value === 'order_received' ? [...new Map(cards.filter(l => isOrderClosed(l.order)).map(l => [l.order._id, l.order] as [string, Order])).values()] : [];
          const pieces = cards.reduce((n, l) => n + (l.p.quantity || 1), 0);
          return (
            <section key={st.value} aria-label={st.label} data-stage={st.value}
              onDragOver={e => { if (!drag) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== st.value) setOver(st.value); }}
              onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(o => (o === st.value ? null : o)); }}
              onDrop={e => { e.preventDefault(); drop(st.value); }}
              className={cn('flex h-full w-[85vw] max-w-[330px] shrink-0 snap-center flex-col rounded-lg border border-line bg-sunken/50 transition-colors md:w-auto md:min-w-[212px] md:max-w-none md:flex-1',
                over === st.value && target && 'border-primary bg-muted')}>
              <header className="flex h-10 shrink-0 items-center gap-2 px-3">
                <span className={cn('h-2 w-2 rounded-full', toneDot(st.tone))} />
                <h2 className="truncate text-sm font-semibold text-ink" title={st.label}><span className="hidden md:max-[1559px]:inline">{st.short}</span><span className="md:max-[1559px]:hidden">{st.label}</span></h2>
                <span className="num text-sm text-ink-3" data-count title={`${cards.length} products, ${pieces} pieces`}>{loading ? '' : cards.length}</span>
                {lateN > 0 && <span className="num ml-auto shrink-0 text-xs font-semibold text-danger" data-late-count>{lateN} late</span>}
                {closedOrders.length > 0 && (
                  <Button variant="ghost" size="xs" data-clear-all className="ml-auto shrink-0" onClick={() => void clearBoard(closedOrders)} title="Take the cards of closed orders off the board. The orders stay in the list under Closed.">Clear all</Button>
                )}
              </header>
              <div className="flex-1 space-y-2 overflow-y-auto overscroll-contain px-2 pb-2">
                {loading ? <><Skeleton className="h-[98px] rounded-md" /><Skeleton className="h-[98px] rounded-md" /></>
                  : cards.map(l => (
                    <BoardCard key={l.key} l={l} actions={actions} dragging={drag?.key === l.key} dim={focusOn && l.order.orderId !== focus} focused={focusOn && l.order.orderId === focus} onFocus={onFocus}
                      onDragStart={() => setDrag(l)} onDragEnd={() => { setDrag(null); setOver(null); }} />
                  ))}
                {!loading && (cards.length === 0 || (over === st.value && target)) && (
                  <p className={cn('rounded-md border border-dashed px-2 py-5 text-center text-xs', over === st.value && target ? 'border-primary text-foreground' : 'border-line-strong text-muted-foreground')}>
                    {over === st.value && target ? `Move to ${st.label}` : 'Nothing here'}
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
