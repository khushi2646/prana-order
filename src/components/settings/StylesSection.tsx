'use client';
import { useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import { Check, Pencil, Plus, Search, Tags, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, keys, mutate, refresh, useCategoryStyles } from '@/lib/client';
import { CATEGORIES } from '@/lib/catalog';
import { plural } from '@/lib/domain';
import { Badge, Button, Card, EmptyState, IconButton, Input, SectionTitle, confirm, toast } from '@/components/ui';

type StyleMap = Record<string, string[]>;
type Usage = Record<string, Record<string, number>>;
interface StylesData { styles: StyleMap; usage?: Usage }
interface StyleRow { name: string; used: number; listed: boolean }

/** Styles with the number of products using each. Not kept on the device, so the names paint from the shared cache first. */
const USAGE_KEY = `${keys.categoryStyles}?usage=1`;
const isProductKey = (k: unknown) => typeof k === 'string' && k.startsWith('/api/products');
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function StyleLine({ row, ready, onRename, onRemove }: { row: StyleRow; ready: boolean; onRename: (to: string) => Promise<boolean>; onRemove: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const busy = useRef(false);
  const commit = async () => {
    if (draft == null || busy.current) return;
    const to = draft.trim();
    if (!to || to === row.name) { setDraft(null); return; }
    busy.current = true;
    const ok = await onRename(to);
    busy.current = false;
    if (ok) setDraft(null);
  };
  return (
    <li className="group flex min-h-10 items-center gap-2 px-4 py-1.5">
      {draft != null ? (
        <form className="flex min-w-0 flex-1 items-center gap-1.5" onSubmit={e => { e.preventDefault(); void commit(); }}>
          <Input size="sm" className="min-w-0 flex-1 sm:max-w-xs" autoFocus value={draft} aria-label={`New name for ${row.name}`} onChange={e => setDraft(e.target.value)} onFocus={e => e.target.select()}
            onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(null); } }} />
          <IconButton type="submit" label="Save name (Enter)" variant="soft"><Check className="h-4 w-4" /></IconButton>
          <IconButton label="Cancel (Esc)" onClick={() => setDraft(null)}><X className="h-4 w-4" /></IconButton>
        </form>
      ) : (
        <>
          <button type="button" disabled={!ready} onClick={() => setDraft(row.name)} title="Click to rename" className="min-w-0 truncate text-left text-base text-ink hover:text-brand disabled:hover:text-ink">{row.name}</button>
          {!row.listed && <Badge tone="warn">Only on products</Badge>}
          <span className={cn('num ml-auto shrink-0 text-xs', row.used ? 'text-ink-2' : 'text-ink-3')}>{!ready ? '' : row.used ? plural(row.used, 'product') : 'Not used'}</span>
          <span className="flex shrink-0 gap-0.5 md:opacity-0 md:transition-opacity md:focus-within:opacity-100 md:group-hover:opacity-100">
            <IconButton label={`Rename ${row.name}`} disabled={!ready} onClick={() => setDraft(row.name)}><Pencil className="h-3.5 w-3.5" /></IconButton>
            <IconButton label={`Remove ${row.name}`} variant="danger-ghost" disabled={!ready} onClick={onRemove}><Trash2 className="h-3.5 w-3.5" /></IconButton>
          </span>
        </>
      )}
    </li>
  );
}

export function StylesSection({ category, query, onCategory, onQuery }: { category: string | null; query: string; onCategory: (c: string) => void; onQuery: (q: string) => void }) {
  const { styles: cached, isLoading } = useCategoryStyles();
  const { data, error } = useSWR<StylesData>(USAGE_KEY);
  const styles = data?.styles ?? cached;
  const usage = data?.usage;
  const ready = !!usage;
  const [adding, setAdding] = useState('');
  // The search box keeps its own text so typing never waits for the URL; every change is mirrored into ?q=.
  const [text, setText] = useState(query);
  const setQuery = (v: string) => { setText(v); onQuery(v); };

  const categories = useMemo(() => {
    const names = Object.keys(styles);
    return [...CATEGORIES.filter(c => names.includes(c)), ...names.filter(c => !CATEGORIES.includes(c))];
  }, [styles]);
  const rowsOf = useMemo(() => {
    const out: Record<string, StyleRow[]> = {};
    for (const c of categories) {
      const list = styles[c] ?? [], u = usage?.[c] ?? {};
      out[c] = [...list.map(name => ({ name, used: u[name] ?? 0, listed: true })), ...Object.keys(u).filter(s => !list.includes(s)).map(name => ({ name, used: u[name], listed: false }))];
    }
    return out;
  }, [categories, styles, usage]);

  const q = text.trim().toLowerCase();
  const current = category && categories.includes(category) ? category : categories[0] ?? '';
  const matches = (c: string) => (rowsOf[c] ?? []).filter(r => !q || r.name.toLowerCase().includes(q));
  const shown = q ? categories.filter(c => matches(c).length > 0) : current ? [current] : [];

  /** Apply optimistically, send, then take the server's lists and counts as the truth. */
  const send = async (body: { category: string; style: string; action: 'add' | 'remove' | 'rename'; newStyle?: string }, optimistic: (list: string[]) => string[], done: (affected: number) => string, undo?: () => void) => {
    const patch = (d?: StylesData) => (d ? { ...d, styles: { ...d.styles, [body.category]: optimistic(d.styles[body.category] ?? []) } } : d);
    void mutate<StylesData>(USAGE_KEY, patch, { revalidate: false });
    void mutate<StylesData>(keys.categoryStyles, patch, { revalidate: false });
    try {
      const res = await api<StylesData & { affected: number }>(keys.categoryStyles, { method: 'POST', body });
      void mutate<StylesData>(USAGE_KEY, { styles: res.styles, usage: res.usage }, { revalidate: false });
      void mutate<StylesData>(keys.categoryStyles, { styles: res.styles }, { revalidate: false });
      if (res.affected) void mutate(isProductKey);
      toast.success(done(res.affected), undo ? { label: 'Undo', onClick: undo } : undefined);
      return true;
    } catch (e) {
      void refresh(USAGE_KEY, keys.categoryStyles);
      toast.error(e);
      return false;
    }
  };

  const add = (c: string, name: string) => send({ category: c, style: name, action: 'add' }, l => [...l, name], () => `“${name}” added to ${c}`);

  const submitAdd = async () => {
    const name = adding.trim();
    if (!name || !current) return;
    if ((styles[current] ?? []).some(s => same(s, name))) { toast.info(`“${name}” is already a ${current} style`); return; }
    setAdding('');
    await add(current, name);
  };

  const rename = async (c: string, row: StyleRow, to: string) => {
    if ((styles[c] ?? []).some(s => s !== row.name && same(s, to))) { toast.error(`“${to}” already exists in ${c}`); return false; }
    if (row.used > 0) {
      const ok = await confirm({ title: `Rename “${row.name}” to “${to}”?`, message: `${plural(row.used, 'product')} will be updated to the new name.`, confirmLabel: 'Rename' });
      if (!ok) return false;
    }
    return send({ category: c, style: row.name, action: 'rename', newStyle: to }, l => (l.includes(row.name) ? l.map(s => (s === row.name ? to : s)) : [...l, to]),
      n => (n ? `Renamed on ${plural(n, 'product')}` : `Renamed to “${to}”`));
  };

  const remove = async (c: string, row: StyleRow) => {
    if (row.used > 0) {
      const ok = await confirm({ title: `Remove “${row.name}”?`, message: `It will be taken off ${plural(row.used, 'product')}. This cannot be undone.`, danger: true, confirmLabel: 'Remove style' });
      if (!ok) return;
    }
    await send({ category: c, style: row.name, action: 'remove' }, l => l.filter(s => s !== row.name),
      n => (n ? `Removed from ${plural(n, 'product')}` : `“${row.name}” removed`), row.used === 0 ? () => void add(c, row.name) : undefined);
  };

  return (
    <Card pad={false}>
      <div className="flex flex-col gap-2.5 px-4 pt-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <SectionTitle className="mb-0.5">Product styles</SectionTitle>
          <p className="text-sm text-ink-3">The style tags you can tick on a product, per category. Renaming or removing one updates every product that uses it.</p>
        </div>
        <Input size="sm" className="sm:w-56 sm:shrink-0" prefix={<Search />} value={text} onChange={e => setQuery(e.target.value)} placeholder="Search all styles" aria-label="Search styles"
          suffix={text ? <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="flex text-ink-3 hover:text-ink"><X className="h-3.5 w-3.5" /></button> : undefined} />
      </div>
      {error && !data && <p className="px-4 pt-2 text-xs text-warn">Product counts could not be loaded, so renaming and removing are off for now.</p>}

      <div className="mt-3 border-t border-line md:grid md:grid-cols-[210px_minmax(0,1fr)]">
        <div role="tablist" aria-label="Category" className="flex gap-1 overflow-x-auto border-b border-line p-2 md:flex-col md:overflow-visible md:border-b-0 md:border-r">
          {categories.map(c => {
            const n = q ? matches(c).length : (rowsOf[c] ?? []).length, active = !q && c === current;
            return (
              <button key={c} type="button" role="tab" aria-selected={active} onClick={() => { setText(''); onCategory(c); }}
                className={cn('flex h-8 shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-md px-2.5 text-sm font-medium transition-colors',
                  active ? 'bg-brand-soft text-brand' : 'text-ink-2 hover:bg-sunken hover:text-ink', q && n === 0 && 'opacity-40')}>
                {c}<span className={cn('num text-2xs', active ? 'text-brand' : 'text-ink-3')}>{n}</span>
              </button>
            );
          })}
        </div>

        <div className="min-w-0">
          {isLoading && !categories.length ? <p className="px-4 py-6 text-sm text-ink-3">Loading styles…</p>
            : q && shown.length === 0 ? <EmptyState className="py-10" icon={<Search />} title="No style matches" description={`Nothing called “${text.trim()}” in any category.`} />
            : shown.map(c => {
              const rows = matches(c);
              return (
                <div key={c}>
                  {q && <p className="eyebrow border-b border-line bg-sunken/60 px-4 py-1.5">{c}</p>}
                  {rows.length === 0 ? <EmptyState className="py-8" icon={<Tags />} title={`No ${c} styles yet`} description="Add the first one below." />
                    : <ul className="divide-y divide-line">{rows.map(r => <StyleLine key={r.name} row={r} ready={ready} onRename={to => rename(c, r, to)} onRemove={() => void remove(c, r)} />)}</ul>}
                </div>
              );
            })}
          {!q && current && (
            <form className="flex items-center gap-2 border-t border-line bg-sunken/40 px-4 py-2.5" onSubmit={e => { e.preventDefault(); void submitAdd(); }}>
              <Input size="sm" className="min-w-0 flex-1 sm:max-w-xs" value={adding} onChange={e => setAdding(e.target.value)} placeholder={`New ${current} style`} aria-label={`New ${current} style`} />
              <Button type="submit" size="sm" variant="soft" icon={<Plus className="h-3.5 w-3.5" />} disabled={!adding.trim()}>Add style</Button>
            </form>
          )}
        </div>
      </div>
    </Card>
  );
}
