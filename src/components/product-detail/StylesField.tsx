'use client';
import { useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import { Check, Pencil, Plus, Settings2, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, keys, mutate, refresh, useCategoryStyles } from '@/lib/client';
import { plural, type Product } from '@/lib/domain';
import { Button, IconButton, Input, Modal, Popover, Spinner, confirm, toast } from '@/components/kit';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { useSavedTick, type ProductEditor } from './editor';
import { SavedTick } from './fields';

const USAGE_KEY = `${keys.categoryStyles}?usage=1`;
interface StylesResponse { styles: Record<string, string[]>; usage?: Record<string, Record<string, number>>; affected?: number }

/**
 * Style tags of a product. The ticked tags show as chips (× takes one off); "Add tag" opens the category's list to tick more.
 * "Edit list" opens the same controls as Settings: add, rename or remove a tag for the whole category.
 */
export function StylesField({ product, editor }: { product: Product; editor: ProductEditor }) {
  const { styles: all } = useCategoryStyles();
  const [open, setOpen] = useState(false);
  const [manage, setManage] = useState(false);
  const [q, setQ] = useState('');
  const [saved, track] = useSavedTick();
  const anchor = useRef<HTMLButtonElement>(null);
  const category = product.category ?? '';
  const list = useMemo(() => all[category] ?? [], [all, category]);
  const ticked = useMemo(() => product.styles ?? [], [product.styles]);
  const shown = list.filter(s => s.toLowerCase().includes(q.trim().toLowerCase()));

  const toggle = (s: string) => { track(editor.update({ styles: ticked.includes(s) ? ticked.filter(x => x !== s) : [...ticked, s] })).catch(() => {}); };

  return (
    <div className="relative flex min-h-8 flex-wrap items-center gap-1 py-1">
      {ticked.map(s => (
        <Badge key={s} variant="outline" title={list.includes(s) || !category ? undefined : 'No longer in the list for this category'}
          className={cn('h-6 gap-0.5 rounded-md border-line-strong pr-0.5 pl-2 text-ink', !list.includes(s) && 'border-dashed text-ink-2')}>
          {s}
          <Button variant="ghost" size="xs" aria-label={`Remove tag ${s}`} title="Take this tag off" onClick={() => toggle(s)} className="size-5 rounded-sm px-0 text-ink-3"><X /></Button>
        </Badge>
      ))}
      {category
        ? <Button ref={anchor} size="xs" aria-expanded={open} onClick={() => setOpen(o => !o)} icon={<Plus />} className="border-dashed border-line-strong text-ink-3">{ticked.length ? 'Add' : 'Add tag'}</Button>
        : ticked.length === 0 && <span className="text-sm text-ink-3">Choose a category to see its tags</span>}
      <SavedTick show={saved} />

      <Popover anchor={anchor} open={open} onClose={() => { setOpen(false); setQ(''); }} className="w-60">
        {list.length > 7 && <div className="border-b border-line p-1.5"><Input size="sm" autoFocus value={q} placeholder="Find a tag" onChange={e => setQ(e.target.value)} /></div>}
        <div className="max-h-64 overflow-y-auto p-1" role="listbox" aria-label={`Style tags for ${category}`}>
          {list.length === 0 && <p className="px-2 py-2 text-sm text-ink-3">No tags for {category} yet.</p>}
          {list.length > 0 && shown.length === 0 && <p className="px-2 py-2 text-sm text-ink-3">No tag matches “{q}”.</p>}
          {shown.map(s => {
            const on = ticked.includes(s);
            return (
              <Button key={s} variant="ghost" role="option" aria-selected={on} onClick={() => toggle(s)} className="w-full justify-start gap-2 rounded-md px-2 font-normal">
                <span aria-hidden className={cn('flex size-4 shrink-0 items-center justify-center rounded-[4px] border', on ? 'border-primary bg-primary text-primary-foreground' : 'border-input')}>{on && <Check className="size-3" />}</span>
                <span className="min-w-0 flex-1 truncate text-left">{s}</span>
              </Button>
            );
          })}
        </div>
        <Separator />
        <div className="p-1">
          <Button variant="ghost" onClick={() => { setOpen(false); setQ(''); setManage(true); }} icon={<Settings2 className="text-ink-3" />} className="w-full justify-start px-2">Edit the {category} list…</Button>
        </div>
      </Popover>
      {manage && <ManageStyles category={category} productId={product._id} onClose={() => setManage(false)} onAdded={s => { if (!ticked.includes(s)) toggle(s); }} />}
    </div>
  );
}

function ManageStyles({ category, productId, onClose, onAdded }: { category: string; productId: string; onClose: () => void; onAdded: (style: string) => void }) {
  const { styles: all } = useCategoryStyles();
  const { data, isLoading } = useSWR<StylesResponse>(USAGE_KEY, { revalidateOnFocus: false });
  const list = (data?.styles ?? all)[category] ?? [];
  const usage = data?.usage?.[category] ?? {};
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  /** One call for all three actions; afterwards every screen that shows styles is brought up to date. */
  const send = async (style: string, action: 'add' | 'remove' | 'rename', newStyle?: string) => {
    setBusy(style);
    try {
      const res = await api<StylesResponse>(keys.categoryStyles, { method: 'POST', body: { category, style, action, newStyle } });
      void mutate(keys.categoryStyles, { styles: res.styles }, { revalidate: false });
      void mutate(USAGE_KEY, { styles: res.styles, usage: res.usage }, { revalidate: false });
      if (action !== 'add') await refresh(keys.products, keys.product(productId));
      return res;
    } catch (e) { toast.error(e); return null; } finally { setBusy(null); }
  };

  /** Count of products using a style, read fresh so the warning is right even if styles were ticked a moment ago. */
  const countUsing = async (style: string) => {
    try { const fresh = await api<StylesResponse>(USAGE_KEY); void mutate(USAGE_KEY, fresh, { revalidate: false }); return fresh.usage?.[category]?.[style] ?? 0; }
    catch { return usage[style] ?? 0; }
  };

  const add = async () => {
    const s = name.trim(); if (!s) return;
    const existing = list.find(x => x.toLowerCase() === s.toLowerCase());
    if (existing) { onAdded(existing); setName(''); toast.info(`“${existing}” is already in the list, so it was ticked on this product.`); return; }
    if (await send(s, 'add')) { setName(''); onAdded(s); void mutate(USAGE_KEY); toast.success(`Added “${s}” to ${category} and ticked it here`); }
  };
  const rename = async (style: string) => {
    const next = draft.trim();
    if (!next || next === style) { setEditing(null); return; }
    const n = await countUsing(style);
    if (n > 0 && !(await confirm({ title: `Rename “${style}” to “${next}”?`, message: `${plural(n, 'product')} in ${category} ${n === 1 ? 'uses' : 'use'} this style. ${n === 1 ? 'It' : 'They'} will all show the new name.`, confirmLabel: 'Rename' }))) return;
    const res = await send(style, 'rename', next);
    if (res) { setEditing(null); toast.success(res.affected ? `Renamed on ${plural(res.affected, 'product')}` : 'Style renamed'); }
  };
  const remove = async (style: string) => {
    const n = await countUsing(style);
    if (!(await confirm({
      title: `Remove “${style}”?`, danger: true, confirmLabel: 'Remove',
      message: n > 0 ? `${plural(n, 'product')} in ${category} ${n === 1 ? 'uses' : 'use'} this style. It will be taken off ${n === 1 ? 'that product' : 'all of them'}.` : `No product uses it. It will be taken off the ${category} list.`,
    }))) return;
    const res = await send(style, 'remove');
    if (res) toast.success(res.affected ? `Removed from ${plural(res.affected, 'product')}` : 'Style removed');
  };

  return (
    <Modal open onClose={onClose} title={`Style tags for ${category}`} width="md" footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void add(); }}>
        <Input autoFocus value={name} placeholder="New style name" onChange={e => setName(e.target.value)} />
        <Button type="submit" variant="primary" icon={<Plus className="h-4 w-4" />} disabled={!name.trim()} loading={busy === name.trim() && !!name.trim()}>Add</Button>
      </form>
      <p className="mt-1.5 text-xs text-ink-3">The list is shared by every {category} product. Renaming or removing a tag changes all products that use it.</p>

      <div className="mt-3 divide-y divide-line rounded-lg border border-line">
        {list.length === 0 && <p className="px-3 py-4 text-sm text-ink-3">No tags yet.</p>}
        {list.map(s => (
          <div key={s} className="flex min-h-10 items-center gap-2 px-3 py-1">
            {editing === s ? (
              <form className="flex flex-1 items-center gap-1.5" onSubmit={e => { e.preventDefault(); void rename(s); }}>
                <Input size="sm" autoFocus value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(null); } }} />
                <Button size="sm" variant="primary" type="submit" loading={busy === s}>Save</Button>
                <IconButton label="Cancel" onClick={() => setEditing(null)}><X className="h-3.5 w-3.5" /></IconButton>
              </form>
            ) : (
              <>
                <span className="min-w-0 flex-1 truncate text-sm text-ink">{s}</span>
                <span className="num shrink-0 text-xs text-ink-3">{isLoading && !data ? '' : (usage[s] ?? 0) > 0 ? `used by ${plural(usage[s], 'product')}` : 'Not used'}</span>
                {busy === s ? <Spinner className="mx-1.5" /> : <>
                  <IconButton label={`Rename ${s}`} onClick={() => { setEditing(s); setDraft(s); }}><Pencil className="h-3.5 w-3.5" /></IconButton>
                  <IconButton label={`Remove ${s}`} variant="danger-ghost" onClick={() => void remove(s)}><Trash2 className="h-3.5 w-3.5" /></IconButton>
                </>}
              </>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}
