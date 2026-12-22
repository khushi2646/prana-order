'use client';
import { useMemo, useState } from 'react';
import useSWR from 'swr';
import { Check, Pencil, Plus, Settings2, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, keys, mutate, refresh, useCategoryStyles } from '@/lib/client';
import { plural, type Product } from '@/lib/domain';
import { Button, IconButton, Input, Modal, Spinner, confirm, toast } from '@/components/ui';
import { useSavedTick, type ProductEditor } from './editor';
import { FieldBox } from './fields';

const USAGE_KEY = `${keys.categoryStyles}?usage=1`;
interface StylesResponse { styles: Record<string, string[]>; usage?: Record<string, Record<string, number>>; affected?: number }

/**
 * Style tags of a product. One click ticks or unticks a tag (saved at once).
 * "Edit list" opens the same controls as Settings: add, rename or remove a style for the whole category.
 */
export function StylesField({ product, editor }: { product: Product; editor: ProductEditor }) {
  const { styles: all } = useCategoryStyles();
  const [manage, setManage] = useState(false);
  const [saved, track] = useSavedTick();
  const category = product.category ?? '';
  const list = useMemo(() => all[category] ?? [], [all, category]);
  const ticked = useMemo(() => product.styles ?? [], [product.styles]);
  // Tags stored on the product that are no longer in the category list still show, so they can be unticked.
  const strays = ticked.filter(s => !list.includes(s));

  const toggle = (s: string) => { track(editor.update({ styles: ticked.includes(s) ? ticked.filter(x => x !== s) : [...ticked, s] })).catch(() => {}); };

  return (
    <FieldBox label={<>Styles{ticked.length > 0 && <span className="num ml-1.5 text-ink-3">{ticked.length} ticked</span>}</>} saved={saved}
      action={category ? <button type="button" onClick={() => setManage(true)} className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"><Settings2 className="h-3 w-3" />Edit list</button> : undefined}>
      {!category && strays.length === 0
        ? <p className="py-1 text-sm text-ink-3">Choose a category to see its styles.</p>
        : list.length === 0 && strays.length === 0
          ? <p className="py-1 text-sm text-ink-3">No styles for {category} yet. <button type="button" className="font-medium text-brand hover:underline" onClick={() => setManage(true)}>Add the first one</button></p>
          : (
            <div className="flex flex-wrap gap-1.5">
              {[...list, ...strays].map(s => {
                const on = ticked.includes(s);
                return (
                  <button key={s} type="button" aria-pressed={on} onClick={() => toggle(s)} title={list.includes(s) ? undefined : 'No longer in the list for this category'}
                    className={cn('inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-sm font-medium transition-colors',
                      on ? 'border-brand bg-brand text-brand-on' : 'border-line-strong bg-surface text-ink-2 hover:border-ink-3 hover:text-ink', !list.includes(s) && 'border-dashed')}>
                    {on && <Check className="h-3 w-3" />}{s}
                  </button>
                );
              })}
            </div>
          )}
      {manage && <ManageStyles category={category} productId={product._id} onClose={() => setManage(false)} onAdded={s => { if (!ticked.includes(s)) toggle(s); }} />}
    </FieldBox>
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
    <Modal open onClose={onClose} title={`Styles for ${category}`} width="md" footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void add(); }}>
        <Input autoFocus value={name} placeholder="New style name" onChange={e => setName(e.target.value)} />
        <Button type="submit" variant="primary" icon={<Plus className="h-4 w-4" />} disabled={!name.trim()} loading={busy === name.trim() && !!name.trim()}>Add</Button>
      </form>
      <p className="mt-1.5 text-xs text-ink-3">The list is shared by every {category} product. Renaming or removing a style changes all products that use it.</p>

      <div className="mt-3 divide-y divide-line rounded-lg border border-line">
        {list.length === 0 && <p className="px-3 py-4 text-sm text-ink-3">No styles yet.</p>}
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
                <span className="min-w-0 flex-1 truncate text-base text-ink">{s}</span>
                <span className="num shrink-0 text-xs text-ink-3">{isLoading && !data ? '' : (usage[s] ?? 0) > 0 ? plural(usage[s], 'product') : 'Not used'}</span>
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
