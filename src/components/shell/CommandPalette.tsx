'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, ClipboardList, CornerDownLeft, Gem, LayoutDashboard, Moon, PackagePlus, PackageSearch, Plus, Ruler, Search, Settings, Shapes, Sun } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchOrder, prefetchProduct, useOrders, useProducts } from '@/lib/client';
import { dueState, fmtDateShort, plural } from '@/lib/domain';
import { Kbd, Portal } from '@/components/ui';
import { Thumb } from '@/components/domain/Thumb';
import { useTheme } from './theme';

interface Item { id: string; group: string; label: string; sub?: string; icon?: ReactNode; thumb?: string | null; href?: string; run?: () => void; onHover?: () => void; badge?: ReactNode }

export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { data: orders } = useOrders();
  const { data: products } = useProducts();
  const { theme, toggle } = useTheme();
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) { setQ(''); setHi(0); } }, [open]);

  const items = useMemo<Item[]>(() => {
    const query = q.trim().toLowerCase();
    const actions: Item[] = [
      { id: 'a-new-order', group: 'Actions', label: 'New order', icon: <Plus />, href: '/orders?new=1' },
      { id: 'a-new-product', group: 'Actions', label: 'New product', icon: <PackagePlus />, href: '/products?new=1' },
      { id: 'a-new-entry', group: 'Actions', label: 'New diamond ledger entry', icon: <Gem />, href: '/ledger?tab=new' },
      { id: 'a-stock', group: 'Actions', label: 'Check diamond stock for an order', icon: <PackageSearch />, href: '/stock-check' },
      { id: 'a-theme', group: 'Actions', label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme', icon: theme === 'dark' ? <Sun /> : <Moon />, run: toggle },
      { id: 'g-home', group: 'Go to', label: 'Dashboard', icon: <LayoutDashboard />, href: '/' },
      { id: 'g-orders', group: 'Go to', label: 'Orders', icon: <ClipboardList />, href: '/orders' },
      { id: 'g-kanban', group: 'Go to', label: 'Production board', icon: <ClipboardList />, href: '/orders?view=board' },
      { id: 'g-products', group: 'Go to', label: 'Products', icon: <Shapes />, href: '/products' },
      { id: 'g-stock', group: 'Go to', label: 'Stock check', icon: <PackageSearch />, href: '/stock-check' },
      { id: 'g-ledger', group: 'Go to', label: 'Diamond ledger', icon: <Gem />, href: '/ledger' },
      { id: 'g-gauge', group: 'Go to', label: 'Diamond gauge', icon: <Ruler />, href: '/gauge' },
      { id: 'g-settings', group: 'Go to', label: 'Settings', icon: <Settings />, href: '/settings' },
    ];
    if (!query) {
      const recent: Item[] = (orders ?? []).slice(0, 5).map(o => ({
        id: 'o-' + o._id, group: 'Recent orders', label: `${o.orderId} · ${o.customerName}`, sub: `${plural(o.products.length, 'product')} · delivery ${fmtDateShort(o.deliveryDate)}`,
        icon: <ClipboardList />, href: `/orders/${o._id}`, onHover: () => prefetchOrder(o._id),
      }));
      return [...actions.slice(0, 4), ...recent, ...actions.slice(4)];
    }
    const words = query.split(/\s+/);
    const match = (hay: string) => words.every(w => hay.includes(w));
    const out: Item[] = [];
    for (const a of actions) if (match(a.label.toLowerCase())) out.push(a);
    let n = 0;
    for (const o of orders ?? []) {
      if (n >= 8) break;
      const hay = `${o.orderId} ${o.customerName} ${o.phoneNumber ?? ''} ${o.products.map(p => `${p.productCode} ${p.vendorDesignCode ?? ''}`).join(' ')}`.toLowerCase();
      if (!match(hay)) continue; n++;
      const due = dueState(o);
      out.push({ id: 'o-' + o._id, group: 'Orders', label: `${o.orderId} · ${o.customerName}`, sub: `${plural(o.products.length, 'product')} · delivery ${fmtDateShort(o.deliveryDate)}${o.phoneNumber ? ' · ' + o.phoneNumber : ''}`,
        icon: <ClipboardList />, href: `/orders/${o._id}`, onHover: () => prefetchOrder(o._id),
        badge: due === 'overdue' ? <span className="text-2xs font-semibold text-danger">Overdue</span> : o.isUrgent ? <span className="text-2xs font-semibold text-danger">Urgent</span> : null });
    }
    n = 0;
    const starts: Item[] = [], rest: Item[] = [];
    for (const p of products ?? []) {
      const code = p.designNumber.toLowerCase();
      const hay = `${code} ${p.category ?? ''} ${p.style ?? ''} ${p.queueCode ?? ''} ${(p.styles ?? []).join(' ')} ${p.status}`.toLowerCase();
      if (!match(hay)) continue;
      const it: Item = { id: 'p-' + p._id, group: 'Products', label: p.designNumber, sub: [p.category, p.style, p.status].filter(Boolean).join(' · '), thumb: p.cadImageUrl || p.referenceImageUrl || null, href: `/products/${p._id}`, onHover: () => prefetchProduct(p._id) };
      (code.startsWith(query) || code.endsWith(query) ? starts : rest).push(it);
    }
    out.push(...[...starts, ...rest].slice(0, 12));
    return out;
  }, [q, orders, products, theme, toggle]);

  useEffect(() => { setHi(0); }, [q]);
  useEffect(() => { const el = listRef.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`); el?.scrollIntoView({ block: 'nearest' }); items[hi]?.onHover?.(); }, [hi, items]);

  if (!open) return null;
  const go = (it?: Item) => { if (!it) return; onClose(); if (it.run) it.run(); else if (it.href) router.push(it.href); };
  let lastGroup = '';

  return (
    <Portal>
      <div className="fixed inset-0 z-[90] flex items-start justify-center px-4 pt-[12vh]">
        <div className="absolute inset-0 animate-fade-in bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
        <div role="dialog" aria-label="Search" className="relative flex max-h-[70vh] w-full max-w-xl animate-pop-in flex-col overflow-hidden rounded-xl bg-raised shadow-pop">
          <div className="flex items-center gap-2.5 border-b border-line px-4">
            <Search className="h-4 w-4 shrink-0 text-ink-3" />
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search orders, customers, design numbers… or type a command"
              className="h-12 flex-1 bg-transparent text-md text-ink placeholder:text-ink-3 focus:outline-none"
              onKeyDown={e => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(h + 1, items.length - 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
                else if (e.key === 'Enter') { e.preventDefault(); go(items[hi]); }
                else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
              }} />
            <Kbd>Esc</Kbd>
          </div>
          <div ref={listRef} className="flex-1 overflow-y-auto p-1.5">
            {items.length === 0 && <p className="px-3 py-8 text-center text-sm text-ink-3">Nothing matches “{q}”.</p>}
            {items.map((it, i) => {
              const header = it.group !== lastGroup ? it.group : null; lastGroup = it.group;
              return (
                <div key={it.id}>
                  {header && <p className="eyebrow px-2.5 pb-1 pt-2.5">{header}</p>}
                  <button type="button" data-i={i} onMouseMove={() => { if (hi !== i) setHi(i); }} onClick={() => go(it)}
                    className={cn('flex w-full items-center gap-3 rounded-md px-2.5 py-1.5 text-left', i === hi ? 'bg-sunken' : '')}>
                    {it.thumb !== undefined
                      ? <Thumb src={it.thumb} size={32} className="h-8 w-8 rounded" />
                      : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-sunken text-ink-2 [&>svg]:h-4 [&>svg]:w-4">{it.icon}</span>}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-medium text-ink">{it.label}</span>
                      {it.sub && <span className="block truncate text-xs text-ink-3">{it.sub}</span>}
                    </span>
                    {it.badge}
                    {i === hi && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-ink-3" />}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-4 border-t border-line bg-sunken/60 px-4 py-2 text-xs text-ink-3">
            <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> move</span>
            <span className="flex items-center gap-1"><Kbd>↵</Kbd> open</span>
            <span className="ml-auto flex items-center gap-1">Press <Kbd>?</Kbd> for shortcuts <ArrowRight className="h-3 w-3" /></span>
          </div>
        </div>
      </div>
    </Portal>
  );
}
