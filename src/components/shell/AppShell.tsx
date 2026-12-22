'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ClipboardList, Gem, LayoutDashboard, LogOut, Menu as MenuIcon, Moon, PackageSearch, PanelLeftClose, PanelLeftOpen, Ruler, Search, Settings, Shapes, Sun, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, clearPersistentCache, getPref, setPref, useOrders } from '@/lib/client';
import { dueState, isOrderClosed } from '@/lib/domain';
import { Kbd, Modal } from '@/components/ui';
import CommandPalette from './CommandPalette';
import { useMounted } from './Providers';
import { useTheme } from './theme';

const NAV = [
  { href: '/', label: 'Dashboard', Icon: LayoutDashboard, key: 'd', exact: true },
  { href: '/orders', label: 'Orders', Icon: ClipboardList, key: 'o' },
  { href: '/products', label: 'Products', Icon: Shapes, key: 'p' },
  { href: '/stock-check', label: 'Stock Check', Icon: PackageSearch, key: 's' },
  { href: '/ledger', label: 'Diamond Ledger', Icon: Gem, key: 'l' },
  { href: '/gauge', label: 'Gauge', Icon: Ruler, key: 'g' },
];

const SHORTCUTS: [string[], string][] = [
  [['⌘', 'K'], 'Search everything / run a command'], [['/'], 'Search'],
  [['G', 'D'], 'Dashboard'], [['G', 'O'], 'Orders'], [['G', 'P'], 'Products'], [['G', 'S'], 'Stock check'], [['G', 'L'], 'Diamond ledger'], [['G', 'G'], 'Gauge'],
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
  const [mobilePath, setMobilePath] = useState<string | null>(null); // menu is open only for the page it was opened on
  const mobile = mobilePath === pathname;
  const setMobile = (open: boolean) => setMobilePath(open ? pathname : null);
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

  const isActive = (n: (typeof NAV)[number]) => (n.exact ? pathname === n.href : pathname.startsWith(n.href));
  const itemCls = (active: boolean, slim: boolean) => cn('group relative flex h-9 items-center gap-3 rounded-md text-base font-medium transition-colors', slim ? 'justify-center px-0' : 'px-2.5',
    active ? 'bg-white/[0.09] text-white' : 'text-white/55 hover:bg-white/[0.05] hover:text-white/90');

  const panel = (slim: boolean) => (
    <>
      <div className={cn('flex h-[60px] shrink-0 items-center border-b border-white/[0.07]', slim ? 'justify-center' : 'justify-between px-4')}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {!slim && <Link href="/" aria-label="Dashboard"><img src="/prana_logo.png" alt="Prana" className="h-6 w-auto" /></Link>}
        <button type="button" onClick={() => { setPref('sidebar-collapsed', !collapsed); setCollapsedPref(!collapsed); }} title={slim ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden h-7 w-7 items-center justify-center rounded-md text-white/40 hover:bg-white/[0.06] hover:text-white md:flex">
          {slim ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      <div className="p-2.5">
        <button type="button" onClick={() => setPalette(true)} title="Search (⌘K)"
          className={cn('flex h-9 w-full items-center gap-2.5 rounded-md border border-white/[0.08] bg-white/[0.04] text-base text-white/45 transition-colors hover:border-white/15 hover:text-white/80', slim ? 'justify-center' : 'px-2.5')}>
          <Search className="h-4 w-4 shrink-0" />
          {!slim && <><span className="flex-1 text-left">Search…</span><span className="rounded border border-white/10 px-1 text-2xs">⌘K</span></>}
        </button>
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2.5">
        {NAV.map(n => {
          const active = isActive(n);
          const badge = n.href === '/orders' && mounted && counts.open > 0 ? counts : null;
          return (
            <Link key={n.href} href={n.href} title={slim ? n.label : undefined} aria-current={active ? 'page' : undefined} className={itemCls(active, slim)}>
              {active && <span className="absolute -left-2.5 top-2 h-5 w-[3px] rounded-r bg-gold" />}
              <n.Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
              {!slim && <span className="flex-1">{n.label}</span>}
              {!slim && badge && (
                <span className="flex items-center gap-1">
                  {badge.late > 0 && <span className="num rounded-full bg-danger/90 px-1.5 text-2xs font-semibold text-white" title={`${badge.late} overdue`}>{badge.late}</span>}
                  <span className="num rounded-full bg-white/10 px-1.5 text-2xs text-white/70" title={`${badge.open} open orders`}>{badge.open}</span>
                </span>
              )}
              {slim && badge && badge.late > 0 && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-danger" />}
            </Link>
          );
        })}
      </nav>

      <div className="flex flex-col gap-0.5 border-t border-white/[0.07] p-2.5">
        <Link href="/settings" title={slim ? 'Settings' : undefined} className={itemCls(pathname.startsWith('/settings'), slim)}>
          <Settings className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />{!slim && 'Settings'}
        </Link>
        <button type="button" onClick={toggle} title={slim ? 'Switch theme' : undefined} className={itemCls(false, slim)}>
          {mounted && theme === 'dark' ? <Sun className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} /> : <Moon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />}
          {!slim && (mounted && theme === 'dark' ? 'Light theme' : 'Dark theme')}
        </button>
        <button type="button" onClick={signOut} title={slim ? 'Sign out' : undefined} className={itemCls(false, slim)}>
          <LogOut className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />{!slim && 'Sign out'}
        </button>
      </div>
    </>
  );

  return (
    <div className="flex h-dvh overflow-hidden">
      {/* Desktop sidebar */}
      <aside className={cn('no-print hidden shrink-0 flex-col bg-sidebar transition-[width] duration-150 md:flex', collapsed ? 'w-[60px]' : 'w-[224px]')}>{panel(collapsed)}</aside>

      {/* Mobile top bar + slide-in menu */}
      <div className="no-print fixed inset-x-0 top-0 z-40 flex h-12 items-center justify-between bg-sidebar px-3 md:hidden">
        <button type="button" aria-label="Menu" onClick={() => setMobile(true)} className="flex h-9 w-9 items-center justify-center text-white/80"><MenuIcon className="h-5 w-5" /></button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/prana_logo.png" alt="Prana" className="h-5 w-auto" />
        <button type="button" aria-label="Search" onClick={() => setPalette(true)} className="flex h-9 w-9 items-center justify-center text-white/80"><Search className="h-5 w-5" /></button>
      </div>
      {mobile && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 animate-fade-in bg-black/50" onClick={() => setMobile(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-sidebar shadow-pop">
            <button type="button" aria-label="Close menu" onClick={() => setMobile(false)} className="absolute right-2 top-4 z-10 flex h-8 w-8 items-center justify-center text-white/60"><X className="h-5 w-5" /></button>
            {panel(false)}
          </aside>
        </div>
      )}

      <main id="main" className="min-w-0 flex-1 overflow-y-auto pt-12 md:pt-0">{mounted ? children : null}</main>

      {palette && <CommandPalette onClose={() => setPalette(false)} />}
      <Modal open={help} onClose={() => setHelp(false)} title="Keyboard shortcuts" width="sm">
        <ul className="space-y-2">
          {SHORTCUTS.map(([ks, label]) => (
            <li key={label} className="flex items-center justify-between gap-4 text-base text-ink-2">
              <span>{label}</span>
              <span className="flex shrink-0 items-center gap-1">{ks.map((k, i) => <span key={i} className="flex items-center gap-1">{i > 0 && ks[0] !== '⌘' && <span className="text-2xs text-ink-3">then</span>}<Kbd>{k}</Kbd></span>)}</span>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}
