'use client';
import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { BASE_COLOURS, BASE_SHAPES } from '@/lib/catalog';
import { canonSize, fmtNum, parseSize, type LedgerData } from '@/lib/domain';
import { Button, Card, Input, SectionTitle, confirm, toast } from '@/components/ui';
import { ledgerActions, type ListField } from './shared';

const bySize = (a: string, b: string) => parseFloat(a) - parseFloat(b) || a.localeCompare(b);

function ListCard({ title, hint, field, values, builtIn = [], locked = [], placeholder, tidy, check, sort }: {
  title: string; hint: string; field: ListField; values: string[]; builtIn?: string[]; locked?: string[]; placeholder: string;
  tidy: (v: string) => string; check?: (v: string) => string | null; sort?: (a: string, b: string) => number;
}) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const next = value.trim() ? tidy(value) : '';
  const problem = next ? (check?.(value) ?? (values.includes(next) || builtIn.includes(next) ? 'Already in the list' : null)) : null;
  const list = sort ? [...values].sort(sort) : values;
  const extra = builtIn.filter(v => !values.includes(v));
  const add = async () => {
    if (!next || problem || busy) return;
    setBusy(true);
    try { await ledgerActions.setList(field, 'add', next); setValue(''); } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const remove = async (v: string) => {
    try { await ledgerActions.setList(field, 'remove', v); toast.success(`Removed ${v}`, { label: 'Undo', onClick: () => { ledgerActions.setList(field, 'add', v).catch(err => toast.error(err)); } }); } catch (e) { toast.error(e); }
  };
  return (
    <Card data-list={field}>
      <SectionTitle count={list.length + extra.length} className="mb-1">{title}</SectionTitle>
      <p className="text-sm text-ink-3">{hint}</p>
      <form className="mt-3 flex items-start gap-2" onSubmit={e => { e.preventDefault(); void add(); }}>
        <div className="max-w-xs flex-1">
          <Input value={value} placeholder={placeholder} invalid={!!problem} aria-label={`Add to ${title.toLowerCase()}`} onChange={e => setValue(e.target.value)} />
          {(problem || (next && next !== value.trim())) && <p className={`mt-1 text-xs ${problem ? 'text-danger' : 'text-ink-3'}`}>{problem ?? <>Will be added as <span className="code font-semibold text-ink">{next}</span></>}</p>}
        </div>
        <Button type="submit" icon={<Plus className="h-4 w-4" />} loading={busy} disabled={!next || !!problem}>Add</Button>
      </form>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {[...extra.map(v => ({ v, fixed: true })), ...list.map(v => ({ v, fixed: locked.includes(v) }))].map(({ v, fixed }) => (
          <span key={v} className="inline-flex h-7 items-center gap-1 rounded-full border border-line-strong bg-surface pl-2.5 pr-1 text-sm text-ink">
            <span className={field === 'sizes' ? 'code num' : ''}>{v}</span>
            {fixed ? <span className="pr-1.5 text-2xs text-ink-3">built in</span>
              : <button type="button" aria-label={`Remove ${v}`} onClick={() => void remove(v)} className="flex h-5 w-5 items-center justify-center rounded-full text-ink-3 hover:bg-danger-soft hover:text-danger"><X className="h-3 w-3" /></button>}
          </span>
        ))}
        {list.length + extra.length === 0 && <span className="text-sm text-ink-3">Nothing saved yet.</span>}
      </div>
    </Card>
  );
}

export function Settings({ ledger }: { ledger: LedgerData }) {
  const upper = (v: string) => v.trim().toUpperCase();
  const count = ledger.entries.length;
  const deleteAll = async () => {
    const pw = await confirm({ title: 'Delete all ledger data?', danger: true, askPassword: true, confirmLabel: 'Delete everything',
      message: <>This permanently deletes all <b>{fmtNum(count)}</b> ledger entries. Stock for every stone goes back to zero and this cannot be undone. Enter the app password to continue.</> });
    if (!pw) return;
    try { await ledgerActions.removeAll(pw); toast.success('All ledger entries were deleted'); } catch (e) { toast.error(e); }
  };
  return (
    <div className="space-y-4">
      <ListCard title="Shapes" hint="Shapes offered in the entry form and wherever a stone shape is typed." field="shapes" values={ledger.shapes ?? []} builtIn={ledger.shapes?.length ? [] : BASE_SHAPES} placeholder="Add a shape, e.g. ASSCHER" tidy={upper} sort={(a, b) => a.localeCompare(b)} />
      <ListCard title="Colours" hint="White is always available." field="colours" values={ledger.colours ?? []} builtIn={ledger.colours?.length ? [] : BASE_COLOURS} locked={['WHITE']} placeholder="Add a colour, e.g. CHAMPAGNE" tidy={upper} />
      <ListCard title="Sizes" hint="Sizes suggested while typing a size. Saved in the standard format: two decimals, longer side first." field="sizes" values={ledger.sizes ?? []} placeholder="Add a size, e.g. 1.2 or 3x5"
        tidy={v => canonSize(null, v)} check={v => (parseSize(v).L == null ? 'Type a size like 1.2 or 5x3' : null)} sort={bySize} />
      <Card className="border border-danger/25">
        <SectionTitle className="mb-1">Delete all ledger data</SectionTitle>
        <p className="max-w-xl text-sm text-ink-3">Removes every entry in the ledger ({fmtNum(count)} right now). The shapes, colours and sizes lists are kept. You will be asked for the app password.</p>
        <Button className="mt-3" variant="danger-ghost" icon={<Trash2 className="h-4 w-4" />} disabled={count === 0} onClick={() => void deleteAll()}>Delete all data</Button>
      </Card>
    </div>
  );
}
