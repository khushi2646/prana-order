'use client';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { api, keys, mutate, refresh } from '@/lib/client';
import { canonSize, fmtDate, fmtNum, type LedgerData, type LedgerEntry } from '@/lib/domain';
import { Badge } from '@/components/ui';

export type EntryType = LedgerEntry['type'];
export type ListField = 'shapes' | 'colours' | 'sizes';

/** The form the server stores: upper-case shape and colour, canonical size. */
export function canonEntry(e: LedgerEntry): LedgerEntry {
  const shape = (e.shape || '').trim().toUpperCase();
  return { ...e, shape, size: canonSize(shape, e.size), colour: (e.colour || '').trim().toUpperCase() || 'WHITE' };
}
export const sizeOf = (e: Pick<LedgerEntry, 'shape' | 'size'>) => canonSize(e.shape, e.size);
export const colourOf = (e: Pick<LedgerEntry, 'colour'>) => (e.colour || '').toUpperCase() || 'WHITE';

/** Newest first: by date, then by when it was typed in. */
export const byNewest = (a: LedgerEntry, b: LedgerEntry) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.id - a.id);

/** In / out / net for a set of entries. A correction counts as in when positive and out when negative. */
export function totalsOf(entries: LedgerEntry[]) {
  let inPcs = 0, inCt = 0, outPcs = 0, outCt = 0;
  for (const e of entries) {
    const p = e.pieces || 0, c = e.carats || 0;
    if (e.type === 'IN') { inPcs += p; inCt += c; }
    else if (e.type === 'OUT') { outPcs += p; outCt += c; }
    else if (e.type === 'CORRECTION') { if (p >= 0) inPcs += p; else outPcs += -p; if (c >= 0) inCt += c; else outCt += -c; }
  }
  return { inPcs, outPcs, inCt, outCt, netPcs: inPcs - outPcs, netCt: inCt - outCt };
}
export const ct = (n: number) => n.toFixed(3);
/** How an entry moves stock: +pieces for IN, −pieces for OUT, the signed number for a correction. */
export const signedPcs = (e: Pick<LedgerEntry, 'type' | 'pieces'>) => (e.type === 'OUT' ? -(e.pieces || 0) : e.pieces || 0);
export const signedCt = (e: Pick<LedgerEntry, 'type' | 'carats'>) => (e.type === 'OUT' ? -(e.carats || 0) : e.carats || 0);
const sign = (n: number, text: string) => (n > 0 ? `+${text}` : n < 0 ? `−${text}` : text);

let lastId = 0;
/** Entry ids are the time the entry was typed in (unchanged from the old app), kept unique within this tab. */
export function newEntryId() { lastId = Math.max(Date.now(), lastId + 1); return lastId; }

/** Re-read the ledger from the server. */
function reload() { return refresh(keys.ledger); }
const patch = (fn: (d: LedgerData) => LedgerData) => mutate<LedgerData>(keys.ledger, d => (d ? fn(d) : d), { revalidate: false });
/** Change the cached ledger straight away, call the server, then confirm with a fresh copy (or roll back on failure). */
async function run<T>(optimistic: (d: LedgerData) => LedgerData, call: () => Promise<T>): Promise<T> {
  void patch(optimistic);
  try { const res = await call(); void reload(); return res; } catch (e) { await reload(); throw e; }
}

export const ledgerActions = {
  reload,
  add: (entry: LedgerEntry) => { const e = canonEntry(entry); return run(d => ({ ...d, entries: [...d.entries.filter(x => x.id !== e.id), e] }), () => api('/api/ledger', { method: 'POST', body: { entry: e } })).then(() => e); },
  remove: (id: number) => run(d => ({ ...d, entries: d.entries.filter(x => x.id !== id) }), () => api('/api/ledger/delete', { method: 'DELETE', body: { id } })),
  setList: (field: ListField, action: 'add' | 'remove', value: string) =>
    run(d => ({ ...d, [field]: action === 'add' ? [...new Set([...(d[field] ?? []), value])] : (d[field] ?? []).filter(v => v !== value) }),
      () => api('/api/ledger/settings', { method: 'POST', body: { field, action, value } })),
  removeAll: (password: string) => api('/api/ledger/all', { method: 'DELETE', body: { password } }).then(() => { void patch(d => ({ ...d, entries: [] })); void reload(); }),
};

const TYPE_TONE = { IN: 'ok', OUT: 'danger', CORRECTION: 'warn' } as const;
const TYPE_LABEL = { IN: 'In', OUT: 'Out', CORRECTION: 'Correction' } as const;
export function TypeBadge({ type }: { type: EntryType }) { return <Badge tone={TYPE_TONE[type] ?? 'neutral'}>{TYPE_LABEL[type] ?? type}</Badge>; }

/** Ledger rows. `action` adds a last column that stays in view when the table scrolls sideways. */
export function EntriesTable({ entries, action, actionLabel = '', className, notes = true }:
  { entries: LedgerEntry[]; action?: (e: LedgerEntry) => ReactNode; actionLabel?: string; className?: string; notes?: boolean }) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className={cn('table', notes ? 'min-w-[860px]' : 'min-w-[640px]')}>
        <thead>
          <tr>
            <th>Date</th><th>Type</th><th>Shape</th><th>Size</th><th>Colour</th><th className="r">Pieces</th><th className="r">Carats</th><th>Ref</th>
            {notes && <th>Notes</th>}
            {action && <th className="!sticky right-0 w-px border-l border-line text-center">{actionLabel}</th>}
          </tr>
        </thead>
        <tbody>
          {entries.map(e => {
            const p = signedPcs(e), c = signedCt(e);
            return (
              <tr key={e.id} data-entry={e.id}>
                <td className="num whitespace-nowrap text-ink-2">{fmtDate(e.date)}</td>
                <td><TypeBadge type={e.type} /></td>
                <td className="font-medium">{e.shape}</td>
                <td className="code num">{sizeOf(e) || '—'}</td>
                <td className="text-ink-2">{colourOf(e)}</td>
                <td className={cn('r font-medium', p < 0 ? 'text-danger' : p > 0 ? 'text-ok' : '')}>{sign(p, fmtNum(Math.abs(p)))}</td>
                <td className="r text-ink-2">{sign(c, ct(Math.abs(c)))}</td>
                <td className="code whitespace-nowrap">{e.ref || <span className="text-ink-3">—</span>}</td>
                {notes && <td className="max-w-[260px] truncate text-ink-2" title={e.notes || undefined}>{e.notes || <span className="text-ink-3">—</span>}</td>}
                {action && <td className="sticky right-0 border-l border-line !bg-surface !py-1 text-center">{action(e)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
