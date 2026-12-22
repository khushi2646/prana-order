'use client';
import { useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, keys, mutate, refresh, useCategoryStyles } from '@/lib/client';
import { CATEGORIES, CATEGORY_MAP } from '@/lib/catalog';
import { plural } from '@/lib/domain';
import { Badge, Button, Card, Chip, EmptyState, IconButton, Input, confirm, toast } from '@/components/kit';
import { SectionHead } from './sections';

type StyleMap = Record<string, string[]>;
type Usage = Record<string, Record<string, number>>;
interface StylesData { styles: StyleMap; usage?: Usage }
interface StyleRow { name: string; used: number; listed: boolean }

/** Styles with the number of products using each. Not kept on the device, so the names paint from the shared cache first. */
const USAGE_KEY = `${keys.categoryStyles}?usage=1`;
const isProductKey = (k: unknown) => typeof k === 'string' && k.startsWith('/api/products');
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** One style. Click the name (or the pencil) to rename it in place: Enter saves, Esc cancels. */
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
  if (draft != null) {
    return (
      <li className="flex h-8 items-center gap-1.5 px-2">
        <Input size="sm" autoFocus value={draft} aria-label={`New name for ${row.name}`} onChange={e => setDraft(e.target.value)} onFocus={e => e.target.select()} onBlur={() => void commit()}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void commit(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); busy.current = true; setDraft(null); } }}
          className="min-w-0 flex-1" />
        <span className="shrink-0 text-2xs text-ink-3">Enter to save</span>
      </li>
    );
  }
  return (
    <li className="group flex h-8 items-center gap-2 pl-4 pr-2 transition-colors hover:bg-sunken/60">
      <Button variant="ghost" size="xs" disabled={!ready} onClick={() => { busy.current = false; setDraft(row.name); }} title="Click to rename"
        className="-ml-1.5 h-6 min-w-0 shrink cursor-text justify-start px-1.5 text-sm font-normal text-foreground hover:bg-transparent disabled:opacity-100"><span className="truncate">{row.name}</span></Button>
      {!row.listed && <Badge tone="warn">Only on products</Badge>}
      {row.used > 0 && <span className="num shrink-0 text-xs text-ink-3" title={`Used by ${plural(row.used, 'product')}`}>{plural(row.used, 'product')}</span>}
      <span className="ml-auto flex shrink-0 gap-0.5 md:opacity-0 md:transition-opacity md:focus-within:opacity-100 md:group-hover:opacity-100">
        <IconButton label={`Rename ${row.name}`} size="xs" disabled={!ready} className="text-muted-foreground" onClick={() => { busy.current = false; setDraft(row.name); }}><Pencil className="size-3" /></IconButton>
        <IconButton label={`Remove ${row.name}`} size="xs" variant="danger-ghost" disabled={!ready} className="text-muted-foreground" onClick={onRemove}><Trash2 className="size-3" /></IconButton>
      </span>
    </li>
  );
}

/** The add box at the foot of a category: type a name, press Enter, type the next one. */
function QuickAdd({ category, onAdd }: { category: string; onAdd: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState('');
  return (
    <form className="flex h-9 items-center gap-2 border-t border-line pl-4 pr-2" onSubmit={async e => { e.preventDefault(); const n = name.trim(); if (n && await onAdd(n)) setName(''); }}>
      <Plus className="h-3.5 w-3.5 shrink-0 text-ink-3" />
      <Input value={name} onChange={e => setName(e.target.value)} placeholder="Add a style" aria-label={`New ${category} style`}
        className="h-full flex-1 rounded-none border-0 bg-transparent px-0 focus-visible:ring-0 dark:bg-transparent" />
      {name.trim() && <Button type="submit" size="xs" variant="soft">Add</Button>}
    </form>
  );
}

export function StylesSection({ category, query, onCategory, onQuery }: { category: string | null; query: string; onCategory: (c: string | null) => void; onQuery: (q: string) => void }) {
  const { styles: cached, isLoading } = useCategoryStyles();
  const { data, error } = useSWR<StylesData>(USAGE_KEY);
  const styles = data?.styles ?? cached;
  const usage = data?.usage;
  const ready = !!usage;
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
  const current = category && categories.includes(category) ? category : null;
  const matches = (c: string) => (rowsOf[c] ?? []).filter(r => !q || r.name.toLowerCase().includes(q));
  const shown = categories.filter(c => (!current || c === current) && (!q || matches(c).length > 0));
  const total = categories.reduce((n, c) => n + (rowsOf[c]?.length ?? 0), 0);
  const inUse = categories.reduce((n, c) => n + (rowsOf[c] ?? []).filter(r => r.used > 0).length, 0);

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

  const put = (c: string, name: string) => send({ category: c, style: name, action: 'add' }, l => [...l, name], () => `“${name}” added to ${c}`);
  const add = (c: string, name: string) => {
    if ((styles[c] ?? []).some(s => same(s, name))) { toast.info(`“${name}” is already a ${c} style`); return Promise.resolve(false); }
    return put(c, name);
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
      const ok = await confirm({ title: `Remove “${row.name}”?`, message: `It is used by ${plural(row.used, 'product')} and will be taken off ${row.used === 1 ? 'it' : 'them'}. This cannot be undone.`, danger: true, confirmLabel: 'Remove style' });
      if (!ok) return;
    }
    await send({ category: c, style: row.name, action: 'remove' }, l => l.filter(s => s !== row.name),
      n => (n ? `Removed from ${plural(n, 'product')}` : `“${row.name}” removed`), row.used === 0 ? () => void put(c, row.name) : undefined);
  };

  return (
    <div>
      <SectionHead title="Product styles"
        action={
          <Input className="w-full shrink-0 sm:w-64" prefix={<Search />} value={text} onChange={e => setQuery(e.target.value)} placeholder="Search all styles" aria-label="Search styles"
            suffix={text ? <IconButton label="Clear search" size="xs" onClick={() => setQuery('')}><X className="size-3.5" /></IconButton> : undefined} />
        }>
        The style tags you can tick on a product, per category. Renaming or removing one updates every product that uses it.
        {ready && total > 0 && <span className="num"> {plural(total, 'style')}, {inUse} in use.</span>}
      </SectionHead>
      {error && !data && <p className="mb-3 text-xs text-warn">Product counts could not be loaded, so renaming and removing are off for now.</p>}

      <div className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
        <Chip active={!current} count={total} onClick={() => onCategory(null)}>All</Chip>
        {categories.map(c => <Chip key={c} active={current === c} count={q ? matches(c).length : rowsOf[c]?.length ?? 0} onClick={() => onCategory(current === c ? null : c)}>{c}</Chip>)}
      </div>

      {isLoading && !categories.length ? <p className="py-6 text-sm text-ink-3">Loading styles…</p>
        : shown.length === 0 ? <Card pad={false}><EmptyState className="py-10" icon={<Search />} title="No style matches" description={`Nothing called “${text.trim()}”${current ? ` in ${current}` : ' in any category'}.`} action={<Button onClick={() => { setQuery(''); }}>Clear search</Button>} /></Card>
        : (
          <div className={cn('gap-4 [&>*]:mb-4 [&>*]:break-inside-avoid', shown.length > 1 ? 'columns-1 sm:columns-2 xl:columns-3' : 'max-w-md')}>
            {shown.map(c => {
              const rows = matches(c);
              return (
                <Card key={c} pad={false} role="region" aria-label={`${c} styles`} className="overflow-hidden">
                  <h3 className="flex h-10 items-center gap-2 border-b border-line px-4 text-sm font-semibold text-ink">
                    {c}
                    {CATEGORY_MAP[c] && <span className="code text-xs font-normal text-ink-3">{CATEGORY_MAP[c].code}</span>}
                    <span className="num ml-auto text-xs font-normal text-ink-3">{q ? `${rows.length} of ${rowsOf[c]?.length ?? 0}` : rows.length}</span>
                  </h3>
                  {rows.length === 0 ? <p className="px-4 py-3 text-sm text-ink-3">No styles yet.</p>
                    : <ul className="py-1">{rows.map(r => <StyleLine key={r.name} row={r} ready={ready} onRename={to => rename(c, r, to)} onRemove={() => void remove(c, r)} />)}</ul>}
                  {!q && <QuickAdd category={c} onAdd={name => add(c, name)} />}
                </Card>
              );
            })}
          </div>
        )}
    </div>
  );
}
