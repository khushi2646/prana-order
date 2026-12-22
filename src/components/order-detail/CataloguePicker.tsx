'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Search } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchProduct, useOrders, useProducts } from '@/lib/client';
import { designNum, fmtCt, fmtG, fmtNum, type ProductLite } from '@/lib/domain';
import { Button, Chip, Input, Kbd, Skeleton } from '@/components/kit';
import { StatusBadge, Thumb } from '@/components/domain';
import { cap } from './lib';

const PAGE = 48;
const weightOf = (p: ProductLite) => {
  const gw = p.goldWeights; if (!gw) return '';
  const hit = ([['18kt', gw.eighteenKt], ['14kt', gw.fourteenKt], ['9kt', gw.nineKt]] as const).find(([, w]) => w != null && w > 0);
  return hit ? `${hit[0]} ${fmtG(hit[1])}` : '';
};

/**
 * Pick a catalogue product by its picture. Search works on the cached catalogue as you type;
 * with nothing typed, the designs ordered most recently come first.
 * ↑ ↓ ← → move, Enter chooses.
 */
export function CataloguePicker({ onPick, onOrder, className }: { onPick: (p: ProductLite) => void; /** Product ids already on this order. */ onOrder?: Set<string>; className?: string }) {
  const { data, isLoading, byId } = useProducts();
  const { data: orders } = useOrders();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [hi, setHi] = useState(0);
  const [limit, setLimit] = useState(PAGE);
  const gridRef = useRef<HTMLDivElement>(null);

  // How often, and how recently, each design has been ordered.
  const usage = useMemo(() => {
    const count = new Map<string, number>(); const recent: string[] = [];
    for (const o of [...(orders ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
      for (const p of o.products) {
        if (!p.productRef) continue;
        const id = String(p.productRef);
        count.set(id, (count.get(id) ?? 0) + 1);
        if (!recent.includes(id)) recent.push(id);
      }
    }
    return { count, recent };
  }, [orders]);

  const cats = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of data ?? []) { const k = (p.category ?? '').trim().toLowerCase(); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [data]);

  const sections = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const inCat = (p: ProductLite) => !cat || (p.category ?? '').trim().toLowerCase() === cat;
    const newest = (a: ProductLite, b: ProductLite) => designNum(b.designNumber) - designNum(a.designNumber);
    if (!words.length) {
      const recent = usage.recent.map(id => byId.get(id)).filter((p): p is ProductLite => !!p && inCat(p)).slice(0, 8);
      const skip = new Set(recent.map(p => p._id));
      const rest = (data ?? []).filter(p => inCat(p) && !skip.has(p._id)).sort(newest);
      return [...(recent.length ? [{ title: 'Recently ordered', items: recent }] : []), { title: recent.length ? 'All designs' : '', items: rest }];
    }
    const exact: ProductLite[] = [], starts: ProductLite[] = [], rest: ProductLite[] = [];
    for (const p of data ?? []) {
      if (!inCat(p)) continue;
      const code = p.designNumber.toLowerCase();
      const hay = `${code} ${p.category ?? ''} ${p.style ?? ''} ${p.queueCode ?? ''} ${p.size ?? ''} ${(p.styles ?? []).join(' ')}`.toLowerCase();
      if (!words.every(w => hay.includes(w))) continue;
      // "p018" finds P018 before P0185; a design number with a category prefix (RNG-P0018) matches on its ending.
      (code === words[0] || code.endsWith(`-${words[0]}`) ? exact : code.startsWith(words[0]) || code.endsWith(words[0]) ? starts : rest).push(p);
    }
    return [{ title: '', items: [...exact, ...starts, ...rest] }];
  }, [data, byId, q, cat, usage]);

  const total = sections.reduce((n, s) => n + s.items.length, 0);
  // Only the last section is long; cut it to what is shown.
  const shown = useMemo(() => { let left = limit; return sections.map(s => { const items = s.items.slice(0, Math.max(0, left)); left -= items.length; return { ...s, items }; }); }, [sections, limit]);
  const flat = useMemo(() => shown.flatMap(s => s.items), [shown]);

  useEffect(() => {
    gridRef.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView({ block: 'nearest' });
    const p = flat[hi]; if (p) prefetchProduct(p._id);
  }, [hi, flat]);

  const cols = () => { const el = gridRef.current?.querySelector('[data-grid]'); return el ? getComputedStyle(el).gridTemplateColumns.split(' ').length : 4; };
  const move = (by: number) => setHi(h => Math.max(0, Math.min(flat.length - 1, h + by)));
  const reset = () => { setHi(0); setLimit(PAGE); };

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="sticky top-0 z-10 -mx-1 -mt-1 bg-surface px-1 pb-1 pt-1">
      <Input autoFocus size="lg" prefix={<Search />} value={q} placeholder="Search by design number, category, style or size" aria-label="Search the catalogue"
        onChange={e => { setQ(e.target.value); reset(); }}
        onKeyDown={e => {
          const atEnd = e.currentTarget.selectionStart === e.currentTarget.value.length;
          if (e.key === 'ArrowDown') { e.preventDefault(); move(cols()); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); move(-cols()); }
          else if (e.key === 'ArrowRight' && atEnd) { e.preventDefault(); move(1); }
          else if (e.key === 'ArrowLeft' && atEnd && hi > 0) { e.preventDefault(); move(-1); }
          else if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && flat[hi]) { e.preventDefault(); onPick(flat[hi]); }
        }} />
      {cats.length > 1 && (
        <div className="-mx-1 mt-2.5 flex gap-1.5 overflow-x-auto px-1 pb-1">
          <Chip active={!cat} onClick={() => { setCat(''); reset(); }} count={data?.length}>All</Chip>
          {cats.map(([k, c]) => <Chip key={k} active={cat === k} onClick={() => { setCat(cat === k ? '' : k); reset(); }} count={c}>{cap(k)}</Chip>)}
        </div>
      )}
      </div>

      <div ref={gridRef} className="mt-1 min-h-0 flex-1">
        {isLoading && !data && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="aspect-[4/5] rounded-lg" />)}</div>}
        {data && total === 0 && (
          <p className="rounded-lg border border-dashed border-line px-4 py-10 text-center text-sm text-ink-3">
            No catalogue product matches {q ? <>“{q}”</> : 'this filter'}. Only products already in the catalogue can be ordered:{' '}
            <Link href="/products?new=1" className="font-medium text-ink-2 underline-offset-2 hover:text-ink hover:underline">add the design under Catalogue</Link> first.
          </p>
        )}
        {shown.map((s, si) => s.items.length > 0 && (
          <section key={s.title || 'results'} className="mb-4">
            {s.title && <h3 className="mb-1.5 text-xs font-medium text-ink-3">{s.title}</h3>}
            <div data-grid className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {s.items.map((p, k) => {
                const i = shown.slice(0, si).reduce((a, x) => a + x.items.length, 0) + k, active = i === hi, here = onOrder?.has(p._id), times = usage.count.get(p._id) ?? 0;
                const stones = p.totalDiamondPcs ? `${fmtNum(p.totalDiamondPcs)} dia${p.totalDiamondWeight ? ` · ${fmtCt(p.totalDiamondWeight, 2)}` : ''}` : '';
                return (
                  <button key={p._id} type="button" data-i={i} onMouseMove={() => { if (hi !== i) setHi(i); }} onClick={() => onPick(p)}
                    className={cn('relative flex min-w-0 flex-col rounded-lg border bg-surface p-1.5 text-left transition-colors', active ? 'border-ink ring-1 ring-ink' : 'border-line')}>
                    <Thumb src={p.cadImageUrl || p.referenceImageUrl} size={320} alt={p.designNumber} className="aspect-square w-full rounded-md" />
                    {here && <span className="absolute left-2.5 top-2.5 flex h-5 items-center gap-1 rounded-full bg-ink px-1.5 text-2xs font-medium text-canvas"><Check className="h-3 w-3" />On this order</span>}
                    <span className="mt-1.5 block min-w-0 px-1 pb-0.5">
                      <span className="flex items-center justify-between gap-1.5"><span className="code truncate text-sm font-semibold text-ink">{p.designNumber}</span>{p.status && p.status !== 'Pending' && <StatusBadge status={p.status} />}</span>
                      <span className="block truncate text-xs text-ink-2">{[p.category && cap(p.category), p.style].filter(Boolean).join(' · ') || 'No details yet'}</span>
                      <span className="num block truncate text-2xs text-ink-3">{[stones, weightOf(p), p.versionCount > 0 ? `${p.versionCount + 1} versions` : '', times > 0 ? `ordered ${times}×` : ''].filter(Boolean).join(' · ') || '\u00a0'}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {total > flat.length && (
          <Button block size="sm" onClick={() => setLimit(l => l + PAGE * 2)} className="mb-2 text-xs text-ink-2">
            Showing {flat.length} of {total}. Show more, or type to narrow down.
          </Button>
        )}
      </div>
      <p className="hidden items-center gap-1 pt-1 text-xs text-ink-3 sm:flex"><Kbd>↑</Kbd><Kbd>↓</Kbd><Kbd>←</Kbd><Kbd>→</Kbd> move <span className="mx-1">·</span> <Kbd>↵</Kbd> choose</p>
    </div>
  );
}
