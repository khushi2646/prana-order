'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchOrder } from '@/lib/client';
import { STAGES, goldColoursOf, type Stage } from '@/lib/domain';
import { Badge, Skeleton, toneDot } from '@/components/ui';
import { DueLabel, Thumb } from '@/components/domain';
import { useOrderActions, type OrderActions } from './actions';
import type { Line } from './query';
import { StageMenu } from './parts';

/** Height that fills the window below the element, so each column can scroll on its own. */
function useFillHeight() {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const calc = () => { const el = ref.current; if (el) setHeight(Math.max(340, Math.round(window.innerHeight - el.getBoundingClientRect().top - 16))); };
    calc();
    window.addEventListener('resize', calc);
    const ro = new ResizeObserver(calc);
    if (ref.current?.parentElement) ro.observe(ref.current.parentElement);
    return () => { window.removeEventListener('resize', calc); ro.disconnect(); };
  }, []);
  return { ref, height };
}

const vendorName = (l: Line) => { const d = l.p.vendorDesignCode || l.p.vendorDescription || 'Vendor piece'; return d.length > 30 ? `${d.slice(0, 30)}…` : d; };

function BoardCard({ l, onDragStart, onDragEnd, dragging, actions: { moveLine, removeLine } }: { l: Line; onDragStart: () => void; onDragEnd: () => void; dragging: boolean; actions: OrderActions }) {
  const router = useRouter();
  const gold = goldColoursOf(l.p);
  return (
    <div draggable
      onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.key); onDragStart(); }}
      onDragEnd={onDragEnd}
      onClick={() => router.push(`/orders/${l.order._id}`)} onMouseEnter={() => prefetchOrder(l.order._id)}
      data-card={l.key}
      className={cn('group relative cursor-grab rounded-md bg-surface p-2.5 shadow-card transition-shadow hover:shadow-lift active:cursor-grabbing', dragging && 'opacity-40')}>
      <button type="button" title="Remove from order" aria-label={`Remove ${l.p.isVendorProduct ? vendorName(l) : l.p.productCode} from ${l.order.orderId}`}
        onClick={e => { e.stopPropagation(); void removeLine(l.order, l.index); }}
        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded text-ink-3 transition-colors hover:bg-danger-soft hover:text-danger md:opacity-0 md:focus:opacity-100 md:group-hover:opacity-100">
        <X className="h-3.5 w-3.5" />
      </button>
      <div className="flex items-start gap-2.5">
        <Thumb src={l.image} size={64} className="h-11 w-11 rounded border border-line" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5 pr-5">
            {l.order.isUrgent && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" title="Urgent" />}
            <span className={cn('font-semibold text-ink', !l.p.isVendorProduct && 'code')}>{l.p.isVendorProduct ? vendorName(l) : l.p.productCode}</span>
            {l.p.isVendorProduct && <Badge tone="violet">Vendor</Badge>}
          </p>
          <Link href={`/orders/${l.order._id}`} onClick={e => e.stopPropagation()} draggable={false} className="code mt-0.5 block truncate text-sm text-brand hover:underline">{l.order.orderId}</Link>
        </div>
      </div>
      {(gold.length > 0 || l.p.goldCarat) && (
        <p className="mt-2 flex flex-wrap items-center gap-1">
          {gold.map(c => <span key={c} className="rounded-full bg-sunken px-1.5 py-0.5 text-2xs font-medium capitalize text-ink-2">{c}</span>)}
          {l.p.goldCarat && <span className="rounded-full bg-sunken px-1.5 py-0.5 text-2xs font-medium uppercase text-ink-2">{l.p.goldCarat}</span>}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <DueLabel order={l.order} className="text-xs" />
        <StageMenu stage={l.p.stage} onChange={s => void moveLine(l.order, l.index, s)} />
      </div>
    </div>
  );
}

/** Production board: one column per stage, one card per order line. Drag a card, or tap its stage pill, to move it. */
export function Board({ lines, loading }: { lines: Line[]; loading: boolean }) {
  const { ref, height } = useFillHeight();
  const actions = useOrderActions();
  const { moveLine } = actions;
  const [drag, setDrag] = useState<Line | null>(null);
  const [over, setOver] = useState<Stage | null>(null);

  const drop = (stage: Stage) => {
    const l = drag; setDrag(null); setOver(null);
    if (l && l.p.stage !== stage) void moveLine(l.order, l.index, stage);
  };

  return (
    <div ref={ref} style={{ height }} className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:snap-none md:px-0">
      {STAGES.map(st => {
        const cards = lines.filter(l => l.p.stage === st.value);
        const target = drag != null && drag.p.stage !== st.value;
        return (
          <section key={st.value} aria-label={st.label} data-stage={st.value}
            onDragOver={e => { if (!drag) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== st.value) setOver(st.value); }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(o => (o === st.value ? null : o)); }}
            onDrop={e => { e.preventDefault(); drop(st.value); }}
            className={cn('flex h-full w-[78vw] max-w-[300px] shrink-0 snap-center flex-col rounded-lg bg-sunken transition-shadow md:w-auto md:min-w-[212px] md:max-w-none md:flex-1',
              over === st.value && target && 'shadow-[inset_0_0_0_2px_rgb(var(--brand))]')}>
            <header className="flex shrink-0 items-center gap-2 px-3 pb-2 pt-2.5">
              <span className={cn('h-2 w-2 rounded-full', toneDot(st.tone))} />
              <h2 className="text-sm font-semibold text-ink">{st.label}</h2>
              <span className="num ml-auto rounded-full bg-surface px-1.5 text-2xs font-medium text-ink-2 shadow-xs">{loading ? '–' : cards.length}</span>
            </header>
            <div className="flex-1 space-y-2 overflow-y-auto overscroll-contain px-2 pb-2">
              {loading ? <><Skeleton className="h-24 rounded-md" /><Skeleton className="h-24 rounded-md" /></>
                : cards.map(l => <BoardCard key={l.key} l={l} actions={actions} dragging={drag?.key === l.key} onDragStart={() => setDrag(l)} onDragEnd={() => { setDrag(null); setOver(null); }} />)}
              {!loading && (cards.length === 0 || (over === st.value && target)) && (
                <p className={cn('rounded-md border border-dashed px-2 py-5 text-center text-xs', over === st.value && target ? 'border-brand text-brand' : 'border-line-strong text-ink-3')}>
                  {over === st.value && target ? `Move to ${st.label}` : 'No products'}
                </p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
