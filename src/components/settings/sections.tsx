'use client';
import { useState } from 'react';
import { ChevronDown, Moon, ShieldAlert, Sun } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, clearPersistentCache, keys, mutate, refresh, useGauge, useOrders, useProducts } from '@/lib/client';
import { CATEGORY_MAP } from '@/lib/catalog';
import { fmtNum, plural } from '@/lib/domain';
import { useTheme } from '@/components/shell/theme';
import { Button, Card, Kbd, SectionTitle, Segmented, confirm, toast } from '@/components/ui';

// ── Category codes (read-only reference) ──────────────────────────────────────

export function CategoryCodesSection() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card pad={false}>
      <div className="px-4 pt-4">
        <SectionTitle className="mb-0.5">Categories and codes</SectionTitle>
        <p className="text-sm text-ink-3">Each category has a code that prefixes its design numbers, and each main style has a code used in the queue code. These are fixed in the app.</p>
      </div>
      <ul className="mt-3 divide-y divide-line border-t border-line">
        {Object.entries(CATEGORY_MAP).map(([name, c]) => (
          <li key={name}>
            <button type="button" aria-expanded={open === name} onClick={() => setOpen(open === name ? null : name)} className="flex w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-sunken/60">
              <span className="code w-10 shrink-0 font-semibold text-brand">{c.code}</span>
              <span className="w-40 shrink-0 text-base font-medium text-ink">{name}</span>
              <span className="hidden min-w-0 flex-1 truncate text-sm text-ink-3 sm:block">{c.styles.map(s => s.label).join(', ')}</span>
              <span className="num ml-auto shrink-0 text-xs text-ink-3">{plural(c.styles.length, 'style')}</span>
              <ChevronDown className={cn('h-4 w-4 shrink-0 text-ink-3 transition-transform', open === name && 'rotate-180')} />
            </button>
            {open === name && (
              <div className="flex flex-wrap gap-1.5 bg-sunken/40 px-4 pb-3 pt-1 sm:pl-[68px]">
                {c.styles.map(s => <span key={s.code} className="inline-flex h-6 items-center gap-1.5 rounded-md border border-line bg-surface px-2 text-xs text-ink-2"><span className="code font-semibold text-ink">{s.code}</span>{s.label}</span>)}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ── Appearance ────────────────────────────────────────────────────────────────

export function AppearanceSection() {
  const { theme, toggle } = useTheme();
  const clear = async () => {
    const ok = await confirm({ title: 'Clear saved data on this device?', message: 'The app keeps a copy of orders, products, the ledger and the gauge in this browser so screens open instantly. Clearing it deletes nothing on the server; everything is downloaded again.', confirmLabel: 'Clear and reload' });
    if (!ok) return;
    // Empty the in-memory copy too, otherwise it is written straight back to the device as the page unloads.
    await mutate(() => true, undefined, { revalidate: false });
    clearPersistentCache();
    window.location.reload();
  };
  return (
    <Card>
      <SectionTitle className="mb-0.5">Appearance and this device</SectionTitle>
      <div className="divide-y divide-line">
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><p className="text-base font-medium text-ink">Theme</p><p className="text-sm text-ink-3">Remembered on this device.</p></div>
          <Segmented value={theme} onChange={v => { if (v !== theme) toggle(); }} options={[{ value: 'light', label: 'Light', icon: <Sun /> }, { value: 'dark', label: 'Dark', icon: <Moon /> }]} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-1 pt-3">
          <div className="min-w-0 flex-1 basis-64"><p className="text-base font-medium text-ink">Saved data on this device</p><p className="text-sm text-ink-3">Use this if a screen shows something out of date. Nothing is deleted from the server.</p></div>
          <Button onClick={() => void clear()}>Clear saved data</Button>
        </div>
      </div>
    </Card>
  );
}

// ── Keyboard shortcuts ────────────────────────────────────────────────────────

const SHORTCUTS: { group: string; rows: { keys: string[]; then?: string; what: string }[] }[] = [
  { group: 'Search', rows: [{ keys: ['⌘', 'K'], what: 'Search orders, products and actions' }, { keys: ['/'], what: 'Search' }, { keys: ['?'], what: 'Show the shortcut help' }] },
  { group: 'Go to', rows: [
    { keys: ['G'], then: 'D', what: 'Dashboard' }, { keys: ['G'], then: 'O', what: 'Orders' }, { keys: ['G'], then: 'P', what: 'Products' },
    { keys: ['G'], then: 'S', what: 'Stock check' }, { keys: ['G'], then: 'L', what: 'Diamond ledger' }, { keys: ['G'], then: 'G', what: 'Gauge' },
  ] },
  { group: 'Create', rows: [{ keys: ['N'], then: 'O', what: 'New order' }, { keys: ['N'], then: 'P', what: 'New product' }, { keys: ['N'], then: 'L', what: 'New ledger entry' }] },
  { group: 'Forms and panels', rows: [{ keys: ['⌘', '↵'], what: 'Save the open form' }, { keys: ['↵'], what: 'Save the cell or field you are editing' }, { keys: ['Esc'], what: 'Close or cancel' }] },
];

export function ShortcutsSection() {
  return (
    <Card>
      <SectionTitle className="mb-0.5">Keyboard shortcuts</SectionTitle>
      <p className="text-sm text-ink-3">They work anywhere outside a text box. On Windows use Ctrl in place of ⌘.</p>
      <div className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {SHORTCUTS.map(g => (
          <div key={g.group}>
            <p className="eyebrow mb-1">{g.group}</p>
            <ul>
              {g.rows.map(r => (
                <li key={r.what} className="flex items-center justify-between gap-3 border-b border-line py-1.5 text-sm text-ink-2 last:border-b-0">
                  {r.what}
                  <span className="flex shrink-0 items-center gap-1">
                    {r.keys.map(k => <Kbd key={k}>{k}</Kbd>)}
                    {r.then && <><span className="text-2xs text-ink-3">then</span><Kbd>{r.then}</Kbd></>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ── Danger zone ───────────────────────────────────────────────────────────────

type Collection = 'orders' | 'products' | 'diamond_gauge';
const isKeyUnder = (prefix: string) => (k: unknown) => typeof k === 'string' && k.startsWith(prefix);

export function DangerSection() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<Collection | null>(null);
  const { data: orders } = useOrders();
  const { data: products } = useProducts();
  const { data: gauge } = useGauge();

  const actions: { collection: Collection; label: string; what: string; count?: number; unit: [string, string]; after: () => void }[] = [
    { collection: 'orders', label: 'Delete all orders', what: 'Every order, with its product lines and follow-ups.', count: orders?.length, unit: ['order', 'orders'], after: () => void mutate(isKeyUnder(keys.orders)) },
    { collection: 'products', label: 'Delete all products', what: 'The whole catalogue: every product, its stone lines and versions.', count: products?.length, unit: ['product', 'products'], after: () => void mutate(isKeyUnder('/api/products')) },
    { collection: 'diamond_gauge', label: 'Delete the whole gauge', what: 'Every size and weight in the diamond gauge.', count: gauge?.length, unit: ['gauge entry', 'gauge entries'], after: () => void refresh(keys.gauge) },
  ];

  const run = async (a: (typeof actions)[number]) => {
    const n = a.count != null ? `${fmtNum(a.count)} ${a.count === 1 ? a.unit[0] : a.unit[1]}` : `every ${a.unit[0]}`;
    const pw = await confirm({
      title: `${a.label}?`, danger: true, askPassword: true, confirmLabel: 'Delete everything',
      message: <>This permanently deletes <strong className="font-semibold text-ink">{n}</strong>. It cannot be undone. Enter the app password to go ahead.</>,
    });
    if (!pw) return;
    setBusy(a.collection);
    try {
      const res = await api<{ deleted: number }>('/api/settings/delete', { method: 'POST', body: { collection: a.collection, password: pw } });
      a.after();
      toast.success(`Deleted ${fmtNum(res.deleted)} ${res.deleted === 1 ? a.unit[0] : a.unit[1]}`);
    } catch (e) { toast.error(e); } finally { setBusy(null); }
  };

  return (
    <Card pad={false} className={cn(open && 'border-danger/40')}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <ShieldAlert className={cn('h-4 w-4 shrink-0', open ? 'text-danger' : 'text-ink-3')} />
        <span className="min-w-0 flex-1">
          <span className={cn('block text-md font-semibold', open ? 'text-danger' : 'text-ink-2')}>Danger zone</span>
          <span className="block text-sm text-ink-3">Delete all orders, all products or the whole gauge. Each needs the app password.</span>
        </span>
        <span className="hidden text-sm font-medium text-ink-3 sm:block">{open ? 'Hide' : 'Show'}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-ink-3 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="divide-y divide-line border-t border-line">
          {actions.map(a => (
            <li key={a.collection} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-base font-medium text-ink">{a.label}</p>
                <p className="text-sm text-ink-3">{a.what} {a.count != null && <span className="num text-ink-2">{a.count === 0 ? 'Nothing to delete right now.' : `${fmtNum(a.count)} ${a.count === 1 ? a.unit[0] : a.unit[1]} today.`}</span>}</p>
              </div>
              <Button variant="danger-ghost" className="border border-danger/30" loading={busy === a.collection} disabled={a.count === 0} onClick={() => void run(a)}>{a.label}</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
