'use client';
import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { BASE_COLOURS, BASE_SHAPES } from '@/lib/catalog';
import { canonSize, fmtNum, parseSize, type LedgerData } from '@/lib/domain';
import { Button, Card, Input, confirm, toast } from '@/components/kit';
import { Badge } from '@/components/ui/badge';
import { PanelHead, ledgerActions, type ListField } from './shared';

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
    <Card pad={false} className="min-w-0" data-list={field}>
      <PanelHead title={title} note={list.length + extra.length} />
      <div className="p-4">
        <form className="flex items-start gap-2" onSubmit={e => { e.preventDefault(); void add(); }}>
          <div className="min-w-0 flex-1">
            <Input value={value} placeholder={placeholder} invalid={!!problem} aria-label={`Add to ${title.toLowerCase()}`} onChange={e => setValue(e.target.value)} />
          </div>
          <Button type="submit" icon={<Plus className="h-4 w-4" />} loading={busy} disabled={!next || !!problem}>Add</Button>
        </form>
        <p className={cn('mt-1.5 text-xs', problem ? 'text-danger' : 'text-ink-3')}>{problem ?? (next && next !== value.trim() ? <>Will be added as <span className="code font-semibold text-ink">{next}</span></> : hint)}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {[...extra.map(v => ({ v, fixed: true })), ...list.map(v => ({ v, fixed: locked.includes(v) }))].map(({ v, fixed }) => (
            <Badge key={v} variant="outline" className="h-6 gap-0.5 rounded-md pr-0.5 pl-2 text-xs font-normal text-ink">
              <span className={field === 'sizes' ? 'code num' : 'font-medium'}>{v}</span>
              {fixed ? <span className="pl-1 pr-1.5 text-2xs text-ink-3">built in</span>
                : <Button variant="ghost" size="xs" aria-label={`Remove ${v}`} onClick={() => void remove(v)} className="size-5 rounded-sm p-0 text-ink-3 hover:bg-danger-soft hover:text-danger dark:hover:bg-danger-soft"><X /></Button>}
            </Badge>
          ))}
          {list.length + extra.length === 0 && <span className="text-sm text-ink-3">Nothing saved yet.</span>}
        </div>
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
    <div className="flex flex-col gap-4">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)]">
        <ListCard title="Shapes" hint="Offered wherever a stone shape is typed." field="shapes" values={ledger.shapes ?? []} builtIn={ledger.shapes?.length ? [] : BASE_SHAPES} placeholder="Add a shape, e.g. ASSCHER" tidy={upper} sort={(a, b) => a.localeCompare(b)} />
        <ListCard title="Colours" hint="White is always available." field="colours" values={ledger.colours ?? []} builtIn={ledger.colours?.length ? [] : BASE_COLOURS} locked={['WHITE']} placeholder="Add a colour, e.g. CHAMPAGNE" tidy={upper} />
        <ListCard title="Sizes" hint="Suggested while typing a size. Saved in the standard format: two decimals, longer side first." field="sizes" values={ledger.sizes ?? []} placeholder="Add a size, e.g. 1.2 or 3x5"
          tidy={v => canonSize(null, v)} check={v => (parseSize(v).L == null ? 'Type a size like 1.2 or 5x3' : null)} sort={bySize} />
      </div>
      <Card pad={false} className="flex flex-row flex-wrap items-center justify-between gap-3 border-danger/30 px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink">Delete all ledger data</h2>
          <p className="mt-0.5 max-w-2xl text-xs text-ink-3">Removes every entry in the ledger ({fmtNum(count)} right now). The shapes, colours and sizes lists are kept. You will be asked for the app password.</p>
        </div>
        <Button variant="danger-ghost" icon={<Trash2 className="h-4 w-4" />} disabled={count === 0} onClick={() => void deleteAll()}>Delete all data</Button>
      </Card>
    </div>
  );
}
