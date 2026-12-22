'use client';
import { useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ClipboardList, Gem, LayoutDashboard, Moon, PackagePlus, PackageSearch, Plus, Ruler, Settings, Shapes, Sun } from 'lucide-react';
import { prefetchOrder, prefetchProduct, useOrders, useProducts } from '@/lib/client';
import { dueState, fmtDateShort, plural } from '@/lib/domain';
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Thumb } from '@/components/domain/Thumb';
import { useTheme } from './theme';

interface Item { id: string; group: string; label: string; sub?: string; icon?: ReactNode; thumb?: string | null; href?: string; run?: () => void; onHover?: () => void; badge?: ReactNode }

/** Mount only while open (`{open && <CommandPalette … />}`) so it always starts with an empty search. */
export default function CommandPalette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { data: orders } = useOrders();
  const { data: products } = useProducts();
  const { theme, toggle } = useTheme();
  const [q, setQ] = useState('');

  const items = useMemo<Item[]>(() => {
    const query = q.trim().toLowerCase();
    const actions: Item[] = [
      { id: 'a-new-order', group: 'Actions', label: 'New order', icon: <Plus />, href: '/orders?new=1' },
      { id: 'a-new-product', group: 'Actions', label: 'New product', icon: <PackagePlus />, href: '/products?new=1' },
      { id: 'a-new-entry', group: 'Actions', label: 'New diamond ledger entry', icon: <Gem />, href: '/ledger?tab=new' },
      { id: 'a-stock', group: 'Actions', label: 'Check diamond stock for an order', icon: <PackageSearch />, href: '/stock-check' },
      { id: 'a-theme', group: 'Actions', label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme', icon: theme === 'dark' ? <Sun /> : <Moon />, run: toggle },
      { id: 'g-home', group: 'Go to', label: 'Home', icon: <LayoutDashboard />, href: '/' },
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

  const go = (it?: Item) => { if (!it) return; onClose(); if (it.run) it.run(); else if (it.href) router.push(it.href); };
  const groups = useMemo(() => {
    const out: { name: string; items: Item[] }[] = [];
    for (const it of items) { const g = out[out.length - 1]; if (g && g.name === it.group) g.items.push(it); else out.push({ name: it.group, items: [it] }); }
    return out;
  }, [items]);

  return (
    <CommandDialog open onOpenChange={o => { if (!o) onClose(); }} title="Search" description="Search orders, customers and design numbers, or run a command" className="top-[12vh] sm:max-w-xl">
      {/* Matching is done above (orders by customer/phone/design, products by number first), so cmdk only handles the keyboard. */}
      <Command shouldFilter={false} onValueChange={v => items.find(i => i.id === v)?.onHover?.()}>
        <CommandInput value={q} onValueChange={setQ} placeholder="Search orders, customers, design numbers… or type a command" />
        <CommandList className="max-h-[60vh]">
          <CommandEmpty>Nothing matches “{q}”.</CommandEmpty>
          {groups.map((g, gi) => (
            <CommandGroup key={g.name + gi} heading={g.name}>
              {g.items.map(it => (
                <CommandItem key={it.id} value={it.id} onSelect={() => go(it)} className="gap-3">
                  {it.thumb !== undefined
                    ? <Thumb src={it.thumb} size={32} className="size-8 rounded-md border" />
                    : <span className="flex size-8 shrink-0 items-center justify-center rounded-md border text-muted-foreground [&>svg]:size-4">{it.icon}</span>}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{it.label}</span>
                    {it.sub && <span className="block truncate text-xs text-muted-foreground">{it.sub}</span>}
                  </span>
                  {it.badge}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
