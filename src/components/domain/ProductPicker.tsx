'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchProduct, useProducts } from '@/lib/client';
import type { ProductLite } from '@/lib/domain';
import { Input } from '@/components/ui';
import { StatusBadge } from './badges';
import { Thumb } from './Thumb';

/** Instant catalogue search (works on the cached product list). ↑ ↓ to move, Enter to choose. */
export function ProductPicker({ onPick, exclude, autoFocus = true, placeholder = 'Search by design number, category or style…', limit = 30, className, filter }:
  { onPick: (p: ProductLite) => void; exclude?: string[]; autoFocus?: boolean; placeholder?: string; limit?: number; className?: string; filter?: (p: ProductLite) => boolean }) {
  const { data, isLoading } = useProducts();
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const results = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const skip = new Set(exclude ?? []);
    const starts: ProductLite[] = [], rest: ProductLite[] = [];
    for (const p of data ?? []) {
      if (skip.has(p._id) || (filter && !filter(p))) continue;
      const code = p.designNumber.toLowerCase();
      const hay = `${code} ${p.category ?? ''} ${p.style ?? ''} ${p.queueCode ?? ''} ${(p.styles ?? []).join(' ')}`.toLowerCase();
      if (!words.every(w => hay.includes(w))) continue;
      (words.length && (code.startsWith(words[0]) || code.endsWith(words[0])) ? starts : rest).push(p);
    }
    return [...starts, ...rest].slice(0, limit);
  }, [data, q, exclude, limit, filter]);
  useEffect(() => { setHi(0); }, [q]);
  useEffect(() => { listRef.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView({ block: 'nearest' }); const p = results[hi]; if (p) prefetchProduct(p._id); }, [hi, results]);

  return (
    <div className={className}>
      <Input autoFocus={autoFocus} prefix={<Search />} value={q} placeholder={placeholder} onChange={e => setQ(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(h + 1, results.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
          else if (e.key === 'Enter' && results[hi]) { e.preventDefault(); onPick(results[hi]); }
        }} />
      <div ref={listRef} className="mt-2 max-h-[52vh] overflow-y-auto rounded-lg border border-line">
        {isLoading && !data && <p className="p-4 text-sm text-ink-3">Loading catalogue…</p>}
        {data && results.length === 0 && <p className="p-4 text-sm text-ink-3">No catalogue product matches “{q}”. Add it under Products first, then come back.</p>}
        {results.map((p, i) => (
          <button key={p._id} type="button" data-i={i} onMouseMove={() => { if (hi !== i) setHi(i); }} onClick={() => onPick(p)}
            className={cn('flex w-full items-center gap-3 border-b border-line px-2.5 py-2 text-left last:border-b-0', i === hi && 'bg-sunken')}>
            <Thumb src={p.cadImageUrl || p.referenceImageUrl} size={96} className="h-11 w-11 rounded-md border border-line" />
            <span className="min-w-0 flex-1">
              <span className="code block truncate text-base font-semibold text-ink">{p.designNumber}</span>
              <span className="block truncate text-xs text-ink-3">{[p.category, p.style, p.size].filter(Boolean).join(' · ') || 'No details yet'}</span>
            </span>
            {p.versionCount > 0 && <span className="shrink-0 text-xs text-ink-3">{p.versionCount + 1} versions</span>}
            <StatusBadge status={p.status} />
          </button>
        ))}
      </div>
    </div>
  );
}
