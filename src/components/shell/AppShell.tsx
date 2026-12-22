'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ClipboardList, Ellipsis, Gem, LayoutGrid, LogOut, Moon, PackageSearch, Plus, Ruler, Search, Settings, Shapes, Sun } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, clearPersistentCache, getPref, setPref, useOrders } from '@/lib/client';
import { dueState, isOrderClosed } from '@/lib/domain';
import { Kbd, Menu, Modal, type MenuItem } from '@/components/kit';
import { Button } from '@/components/ui/button';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem,
  SidebarProvider, SidebarRail, SidebarTrigger,
} from '@/components/ui/sidebar';
import CommandPalette from './CommandPalette';
import { useMounted } from './Providers';
import { useTheme } from './theme';

const NAV = [
  { href: '/', label: 'Home', Icon: LayoutGrid, key: 'd', exact: true, group: 0 },
  { href: '/orders', label: 'Orders', Icon: ClipboardList, key: 'o', group: 0 },
  { href: '/products', label: 'Catalogue', Icon: Shapes, key: 'p', group: 0 },
  { href: '/stock-check', label: 'Stock check', Icon: PackageSearch, key: 's', group: 1 },
  { href: '/ledger', label: 'Ledger', Icon: Gem, key: 'l', group: 1 },
  { href: '/gauge', label: 'Gauge', Icon: Ruler, key: 'g', group: 1 },
];
const GROUPS = [null, 'Diamonds'];
/** Shown in the phone tab bar; the rest sit behind "More". */
const TABS = ['/', '/orders', '/products', '/ledger'];

const SHORTCUTS: [string[], string][] = [
  [['⌘', 'K'], 'Search orders, products and actions'], [['/'], 'Search'],
  [['G', 'D'], 'Home'], [['G', 'O'], 'Orders'], [['G', 'P'], 'Catalogue'], [['G', 'S'], 'Stock check'], [['G', 'L'], 'Diamond ledger'], [['G', 'G'], 'Gauge'],
  [['N', 'O'], 'New order'], [['N', 'P'], 'New product'], [['N', 'L'], 'New ledger entry'],
  [['⌘', '↵'], 'Save the open form'], [['Esc'], 'Close the open panel'], [['?'], 'This list'],
];

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const mounted = useMounted();
  const { theme, toggle } = useTheme();
  const { data: orders } = useOrders();
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const [collapsedPref, setCollapsedPref] = useState<boolean | null>(null);
  const collapsed = collapsedPref ?? (mounted ? getPref('sidebar-collapsed', false) : false);
  const pending = useRef<{ k: string; t: number } | null>(null);


  const counts = useMemo(() => {
    const open = (orders ?? []).filter(o => !isOrderClosed(o));
    return { open: open.length, late: open.filter(o => dueState(o) === 'overdue').length };
  }, [orders]);

  const signOut = useCallback(async () => { await api('/api/auth', { method: 'DELETE' }).catch(() => {}); clearPersistentCache(); window.location.href = '/login'; }, []);

  // Global keyboard shortcuts (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p); return; }
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || !el || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return;
      if (document.querySelector('[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      const prev = pending.current && Date.now() - pending.current.t < 900 ? pending.current.k : null;
      pending.current = null;
      if (prev === 'g') { const n = NAV.find(x => x.key === k); if (n) { e.preventDefault(); router.push(n.href); } return; }
      if (prev === 'n') { const to = { o: '/orders?new=1', p: '/products?new=1', l: '/ledger?tab=new' }[k]; if (to) { e.preventDefault(); router.push(to); } return; }
      if (k === '/') { e.preventDefault(); setPalette(true); }
      else if (e.key === '?') { e.preventDefault(); setHelp(true); }
      else if (k === 'g' || k === 'n') pending.current = { k, t: Date.now() };
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);

  const isActive = (n: { href: string; exact?: boolean }) => (n.exact ? pathname === n.href : pathname.startsWith(n.href));
  const dark = mounted && theme === 'dark';
  const newItems: MenuItem[] = [
    { label: 'New order', icon: <ClipboardList />, hint: 'N O', onSelect: () => router.push('/orders?new=1') },
    { label: 'New product', icon: <Shapes />, hint: 'N P', onSelect: () => router.push('/products?new=1') },
    { label: 'Ledger entry', icon: <Gem />, hint: 'N L', onSelect: () => router.push('/ledger?tab=new') },
  ];
  const moreItems: MenuItem[] = [
    { label: 'Stock check', icon: <PackageSearch />, onSelect: () => router.push('/stock-check') },
    { label: 'Gauge', icon: <Ruler />, onSelect: () => router.push('/gauge') },
    { label: 'Settings', icon: <Settings />, onSelect: () => router.push('/settings') },
    { label: dark ? 'Light theme' : 'Dark theme', icon: dark ? <Sun /> : <Moon />, onSelect: toggle, separatorBefore: true },
    { label: 'Sign out', icon: <LogOut />, onSelect: signOut },
  ];

  return (
    <SidebarProvider open={!collapsed} onOpenChange={o => { setPref('sidebar-collapsed', !o); setCollapsedPref(!o); }}
      className="h-dvh min-h-0 overflow-hidden" style={{ '--sidebar-width': '14.25rem' } as React.CSSProperties}>
      <Sidebar collapsible="icon" className="no-print">
        <SidebarHeader className="gap-2">
          <div className="flex h-9 items-center justify-between pl-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:pl-0">
            <Link href="/" aria-label="Prana, home" className="logo-mark block h-[18px] group-data-[collapsible=icon]:hidden" />
            <SidebarTrigger className="text-muted-foreground" />
          </div>
          <div className="flex gap-1.5 group-data-[collapsible=icon]:flex-col">
            <Button variant="outline" onClick={() => setPalette(true)} title="Search (⌘K)" className="min-w-0 flex-1 justify-start gap-2 bg-background px-2 font-normal text-muted-foreground group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:flex-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
              <Search className="size-3.5" />
              <span className="flex-1 truncate text-left group-data-[collapsible=icon]:hidden">Search</span>
              <Kbd className="group-data-[collapsible=icon]:hidden">⌘K</Kbd>
            </Button>
            <Menu align="start" items={newItems} trigger={(_, open) => <Button size="icon" aria-label="Create" aria-expanded={open} title="Create"><Plus /></Button>} />
          </div>
        </SidebarHeader>

        <SidebarContent>
          {GROUPS.map((g, gi) => (
            <SidebarGroup key={gi} className={gi > 0 ? 'pt-0' : undefined}>
              {g && <SidebarGroupLabel>{g}</SidebarGroupLabel>}
              <SidebarGroupContent>
                <SidebarMenu>
                  {NAV.filter(n => n.group === gi).map(n => {
                    const active = isActive(n);
                    const badge = n.href === '/orders' && mounted && counts.open > 0 ? counts : null;
                    return (
                      <SidebarMenuItem key={n.href}>
                        <SidebarMenuButton asChild isActive={active} tooltip={n.label}>
                          <Link href={n.href} aria-current={active ? 'page' : undefined}><n.Icon strokeWidth={1.75} /><span>{n.label}</span></Link>
                        </SidebarMenuButton>
                        {badge && (
                          <SidebarMenuBadge className="num gap-1.5 font-normal">
                            {badge.late > 0 && <span className="font-medium text-destructive" title={`${badge.late} overdue`}>{badge.late} late</span>}
                            <span className="text-muted-foreground" title={`${badge.open} open orders`}>{badge.open}</span>
                          </SidebarMenuBadge>
                        )}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>

        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname.startsWith('/settings')} tooltip="Settings"><Link href="/settings"><Settings strokeWidth={1.75} /><span>Settings</span></Link></SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={toggle} tooltip={dark ? 'Light theme' : 'Dark theme'}>{dark ? <Sun strokeWidth={1.75} /> : <Moon strokeWidth={1.75} />}<span>{dark ? 'Light theme' : 'Dark theme'}</span></SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={signOut} tooltip="Sign out"><LogOut strokeWidth={1.75} /><span>Sign out</span></SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      {/* Phone: slim top bar and a tab bar at the bottom, where thumbs reach. */}
      <div className="no-print fixed inset-x-0 top-0 z-40 flex h-12 items-center justify-between border-b bg-background/90 pr-2 pl-4 backdrop-blur-md md:hidden">
        <Link href="/" aria-label="Prana, home" className="logo-mark block h-[18px]" />
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Search" onClick={() => setPalette(true)}><Search /></Button>
          <Menu align="end" items={newItems} trigger={() => <Button size="icon" aria-label="Create"><Plus /></Button>} />
        </div>
      </div>
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 grid h-14 grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
        {NAV.filter(n => TABS.includes(n.href)).map(n => {
          const active = isActive(n);
          return (
            <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('relative flex flex-col items-center justify-center gap-0.5 text-2xs', active ? 'font-medium text-foreground' : 'text-muted-foreground')}>
              <n.Icon className="size-5" strokeWidth={active ? 2 : 1.6} />{n.label}
              {n.href === '/orders' && mounted && counts.late > 0 && <span className="absolute top-1.5 right-[calc(50%-16px)] size-1.5 rounded-full bg-destructive" />}
            </Link>
          );
        })}
        <Menu align="end" className="h-14 w-full" items={moreItems} trigger={() => {
          const active = ['/stock-check', '/gauge', '/settings'].some(h => pathname.startsWith(h));
          return <button type="button" className={cn('flex h-14 w-full flex-col items-center justify-center gap-0.5 text-2xs', active ? 'font-medium text-foreground' : 'text-muted-foreground')}><Ellipsis className="size-5" strokeWidth={1.6} />More</button>;
        }} />
      </nav>

      <main id="main" className="min-w-0 flex-1 overflow-y-auto bg-background pt-12 pb-14 md:pt-0 md:pb-0">{mounted ? children : null}</main>

      {palette && <CommandPalette onClose={() => setPalette(false)} />}
      <Modal open={help} onClose={() => setHelp(false)} title="Keyboard shortcuts" width="sm">
        <ul className="space-y-2">
          {SHORTCUTS.map(([ks, label]) => (
            <li key={label} className="flex items-center justify-between gap-4 text-sm text-ink-2">
              <span>{label}</span>
              <span className="flex shrink-0 items-center gap-1">{ks.map((k, i) => <span key={i} className="flex items-center gap-1">{i > 0 && ks[0] !== '⌘' && <span className="text-2xs text-muted-foreground">then</span>}<Kbd>{k}</Kbd></span>)}</span>
            </li>
          ))}
        </ul>
      </Modal>
    </SidebarProvider>
  );
}
