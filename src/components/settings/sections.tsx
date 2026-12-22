'use client';
import { useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, clearPersistentCache, keys, mutate, refresh, useGauge, useOrders, useProducts } from '@/lib/client';
import { CATEGORY_MAP } from '@/lib/catalog';
import { fmtNum, plural } from '@/lib/domain';
import { Button, Card, Kbd, confirm, toast } from '@/components/kit';
import { Badge } from '@/components/ui/badge';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Separator } from '@/components/ui/separator';
import { useThemeMode, type ThemeMode } from './themeMode';

/** Title and one-line explanation at the top of a settings section. */
export function SectionHead({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 sm:flex-nowrap">
      <div className="min-w-0 max-w-2xl flex-1">
        <h2 className="text-md font-semibold text-ink">{title}</h2>
        {children && <p className="mt-0.5 text-sm text-ink-3">{children}</p>}
      </div>
      {action}
    </div>
  );
}

/** One setting: what it is on the left, the control on the right. */
function SettingRow({ title, children, control }: { title: string; children?: React.ReactNode; control: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3.5">
      <div className="min-w-0 flex-1 basis-64"><p className="text-sm font-medium text-ink">{title}</p>{children && <p className="mt-0.5 text-sm text-ink-3">{children}</p>}</div>
      {control}
    </div>
  );
}

// ── Categories and codes (read-only reference) ────────────────────────────────

export function CategoryCodesSection() {
  const { data: products } = useProducts();
  const counts = new Map<string, number>();
  for (const p of products ?? []) counts.set(p.category ?? '', (counts.get(p.category ?? '') ?? 0) + 1);
  return (
    <div>
      <SectionHead title="Categories and codes">Each category has a code that starts its design numbers (<span className="code text-ink-2">RNG-P0317</span>), and each main style has a code used in the queue code. These are fixed in the app.</SectionHead>
      <Card pad={false} className="divide-y">
        <div className="hidden h-9 items-center gap-4 px-4 text-xs font-medium text-ink-3 sm:flex">
          <span className="w-12">Code</span><span className="w-40">Category</span><span className="flex-1">Main styles and their codes</span><span className="w-20 text-right">Products</span>
        </div>
        {Object.entries(CATEGORY_MAP).map(([name, c]) => (
          <div key={name} className="flex flex-col gap-x-4 gap-y-2 px-4 py-3 sm:flex-row sm:items-start">
            <div className="flex items-center gap-4 sm:contents">
              <span className="code w-12 shrink-0 text-sm font-semibold text-ink sm:pt-0.5">{c.code}</span>
              <span className="min-w-0 flex-1 text-sm font-medium text-ink sm:w-40 sm:flex-none sm:pt-0.5">{name}</span>
              <span className="num text-xs text-ink-3 sm:hidden">{plural(counts.get(name) ?? 0, 'product')}</span>
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap gap-1">
              {c.styles.map(s => (
                <Badge key={s.code} variant="outline" className="h-6 gap-1.5 rounded-md px-1.5 text-xs font-normal text-ink-2"><span className="code font-medium text-foreground">{s.code}</span>{s.label}</Badge>
              ))}
            </div>
            <span className="num hidden w-20 shrink-0 pt-0.5 text-right text-sm text-ink-2 sm:block">{products ? fmtNum(counts.get(name) ?? 0) : ''}</span>
          </div>
        ))}
      </Card>
    </div>
  );
}

// ── Appearance ────────────────────────────────────────────────────────────────

/** A small picture of the app in one theme. `dark` flips the tokens inside it, whatever the page theme is. */
function ThemePreview({ dark, split }: { dark: boolean; split?: boolean }) {
  const half = (isDark: boolean, clip?: string) => (
    <div style={clip ? { clipPath: clip } : undefined} className={cn('absolute inset-0 flex', isDark ? 'dark bg-background' : 'bg-white')}>
      <div className={cn('flex w-[30%] flex-col gap-1 border-r p-1.5', isDark ? 'border-line bg-sidebar' : 'border-black/10 bg-black/[0.03]')}>
        {[0, 1, 2].map(i => <span key={i} className={cn('h-1 rounded-full', isDark ? 'bg-ink-3/50' : 'bg-black/20', i === 0 ? 'w-4/5' : 'w-3/5')} />)}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-1.5">
        <span className={cn('h-1.5 w-2/5 rounded-full', isDark ? 'bg-ink' : 'bg-black/80')} />
        {[0, 1, 2].map(i => <span key={i} className={cn('h-2.5 rounded-sm border', isDark ? 'border-line bg-surface' : 'border-black/10 bg-white')} />)}
      </div>
    </div>
  );
  return (
    <div aria-hidden className="relative h-[68px] w-full overflow-hidden rounded-md border border-line">
      {split ? <>{half(false)}{half(true, 'polygon(100% 0, 100% 100%, 0 100%)')}</> : half(dark)}
    </div>
  );
}

export function AppearanceSection() {
  const { mode, theme, setMode, systemDark } = useThemeMode();
  const clear = async () => {
    const ok = await confirm({ title: 'Clear saved data on this device?', message: 'The app keeps a copy of orders, products, the ledger and the gauge in this browser so screens open instantly. Clearing it deletes nothing on the server; everything is downloaded again.', confirmLabel: 'Clear and reload' });
    if (!ok) return;
    // Empty the in-memory copy too, otherwise it is written straight back to the device as the page unloads.
    await mutate(() => true, undefined, { revalidate: false });
    clearPersistentCache();
    window.location.reload();
  };
  const options: { value: ThemeMode; label: string; note: string; Icon: typeof Sun }[] = [
    { value: 'light', label: 'Light', note: 'White background', Icon: Sun },
    { value: 'dark', label: 'Dark', note: 'Easier in a dim room', Icon: Moon },
    { value: 'system', label: 'Match this device', note: `Your device is set to ${systemDark ? 'dark' : 'light'}`, Icon: Monitor },
  ];
  return (
    <div className="max-w-3xl">
      <SectionHead title="Appearance">How the app looks and what it keeps on this device. These choices are for this browser only.</SectionHead>
      <Card pad={false}>
        <div className="px-4 py-3.5">
          <p className="text-sm font-medium text-foreground">Theme</p>
          <RadioGroup aria-label="Theme" value={mode} onValueChange={v => setMode(v as ThemeMode)} className="mt-2.5 grid gap-3 sm:grid-cols-3">
            {options.map(o => (
              <label key={o.value} htmlFor={`theme-${o.value}`} className="cursor-pointer rounded-lg border p-2 transition-colors hover:border-line-strong has-data-[state=checked]:border-foreground">
                <ThemePreview dark={o.value === 'dark'} split={o.value === 'system'} />
                <span className="mt-2 flex items-center gap-2 px-1 pb-0.5">
                  <o.Icon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-foreground">{o.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{o.note}</span>
                  </span>
                  <RadioGroupItem id={`theme-${o.value}`} value={o.value} />
                </span>
              </label>
            ))}
          </RadioGroup>
          <p className="mt-2.5 text-xs text-muted-foreground">
            {mode === 'system' ? `Following this device: ${theme} right now. It switches when the device does.` : 'The sun and moon button at the bottom of the sidebar switches between light and dark from any screen.'}
          </p>
        </div>
        <Separator />
        <SettingRow title="Saved data on this device" control={<Button onClick={() => void clear()}>Clear saved data</Button>}>
          A copy of orders, products, the ledger and the gauge is kept in this browser so screens open instantly. Clear it if a screen shows something out of date. Nothing is deleted from the server.
        </SettingRow>
      </Card>
    </div>
  );
}

// ── Keyboard shortcuts ────────────────────────────────────────────────────────

const SHORTCUTS: { group: string; rows: { keys: string[]; then?: string; what: string }[] }[] = [
  { group: 'Search', rows: [{ keys: ['⌘', 'K'], what: 'Search orders, products and actions' }, { keys: ['/'], what: 'Search' }, { keys: ['?'], what: 'Show the shortcut list' }] },
  { group: 'Go to', rows: [
    { keys: ['G'], then: 'D', what: 'Home' }, { keys: ['G'], then: 'O', what: 'Orders' }, { keys: ['G'], then: 'P', what: 'Catalogue' },
    { keys: ['G'], then: 'S', what: 'Stock check' }, { keys: ['G'], then: 'L', what: 'Diamond ledger' }, { keys: ['G'], then: 'G', what: 'Gauge' },
  ] },
  { group: 'Create', rows: [{ keys: ['N'], then: 'O', what: 'New order' }, { keys: ['N'], then: 'P', what: 'New product' }, { keys: ['N'], then: 'L', what: 'New ledger entry' }] },
  { group: 'Forms and panels', rows: [{ keys: ['⌘', '↵'], what: 'Save the open form' }, { keys: ['↵'], what: 'Save the cell or field you are editing' }, { keys: ['Esc'], what: 'Close or cancel' }] },
  { group: 'Diamond gauge', rows: [
    { keys: ['0–9'], what: 'Start a lookup from anywhere on the screen' }, { keys: ['↑', '↓', '←', '→'], what: 'Move between carat and rate cells' },
    { keys: ['↵'], what: 'Change the cell, then save and move down' }, { keys: ['Tab'], what: 'Save and move to the next cell' },
  ] },
];

export function ShortcutsSection() {
  return (
    <div className="max-w-4xl">
      <SectionHead title="Keyboard shortcuts">They work anywhere outside a text box. On Windows use Ctrl in place of ⌘. Press <Kbd>?</Kbd> on any screen to see the main ones.</SectionHead>
      <div className="columns-1 gap-4 md:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
        {SHORTCUTS.map(g => (
          <Card key={g.group} pad={false}>
            <h3 className="flex h-10 items-center border-b px-4 text-sm font-semibold text-foreground">{g.group}</h3>
            <ul className="divide-y">
              {g.rows.map(r => (
                <li key={r.what} className="flex min-h-9 items-center justify-between gap-3 px-4 py-1.5 text-sm text-ink-2">
                  {r.what}
                  <span className="flex shrink-0 items-center gap-1">
                    {r.keys.map(k => <Kbd key={k}>{k}</Kbd>)}
                    {r.then && <><span className="text-2xs text-ink-3">then</span><Kbd>{r.then}</Kbd></>}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ── Danger zone ───────────────────────────────────────────────────────────────

type Collection = 'orders' | 'products' | 'diamond_gauge';
const isKeyUnder = (prefix: string) => (k: unknown) => typeof k === 'string' && k.startsWith(prefix);

export function DangerSection() {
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
    <div className="max-w-3xl">
      <SectionHead title="Danger zone">These delete everything of one kind, for everyone, and cannot be undone. Each one asks for the app password first.</SectionHead>
      <Card pad={false} className="border-danger/30"><ul className="divide-y divide-danger/20">
        {actions.map(a => (
          <li key={a.collection} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3.5">
            <div className="min-w-0 flex-1 basis-60">
              <p className="text-sm font-medium text-ink">{a.label}</p>
              <p className="mt-0.5 text-sm text-ink-3">{a.what} {a.count != null && <span className="num text-ink-2">{a.count === 0 ? 'Nothing to delete right now.' : `${fmtNum(a.count)} ${a.count === 1 ? a.unit[0] : a.unit[1]} today.`}</span>}</p>
            </div>
            <Button variant="danger-ghost" className="border border-danger/30" loading={busy === a.collection} disabled={a.count === 0} onClick={() => void run(a)}>{a.label}</Button>
          </li>
        ))}
      </ul></Card>
    </div>
  );
}
