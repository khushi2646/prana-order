'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ListFilter, PencilLine, Plus } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtDate, fmtINR, fmtNum, todayInput, type LedgerEntry, type StockGroup } from '@/lib/domain';
import { Button, Drawer, Field, Input, Modal, toast } from '@/components/kit';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { EntryPreset } from './EntryForm';
import { LeftBar, RefLink, STATE_LABEL, TypeMark, colourOf, ct, ledgerActions, newEntryId, sign, signedCt, signedPcs, sizeOf, stockState, useOrderLinks, useValuer } from './shared';

/** Count the stones, type what is really there: saves a CORRECTION entry for the difference. */
export function CorrectionModal({ group, onClose }: { group: StockGroup; onClose: () => void }) {
  const [pieces, setPieces] = useState(String(group.netPcs));
  const [carats, setCarats] = useState(ct(group.netCt));
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const p = Number(pieces), c = Number(carats);
  const valid = pieces.trim() !== '' && carats.trim() !== '' && Number.isInteger(p) && Number.isFinite(c);
  const dP = valid ? p - group.netPcs : 0, dC = valid ? +(c - group.netCt).toFixed(3) : 0;
  const submit = async () => {
    if (!valid) return setError('Enter the pieces and carats actually in stock.');
    if (dP === 0 && dC === 0) return setError('That is the same as the ledger, so there is nothing to correct.');
    const entry: LedgerEntry = { id: newEntryId(), date: todayInput(), type: 'CORRECTION', shape: group.shape, size: group.size, colour: group.colour || 'WHITE', pieces: dP, carats: dC, notes: notes.trim() || undefined };
    setSaving(true);
    try { await ledgerActions.add(entry); toast.success(`Stock corrected: ${group.shape} ${group.size} is now ${fmtNum(p)} pcs`); onClose(); }
    catch (e) { toast.error(e); } finally { setSaving(false); }
  };
  const diff = (n: number, text: string) => (n > 0 ? `+${text}` : n < 0 ? `−${text}` : 'no change');
  return (
    <Modal open onClose={onClose} width="sm" title={<>Correct stock <span className="code text-ink-2">{group.shape} {group.size}</span></>}>
      <form onSubmit={e => { e.preventDefault(); void submit(); }}>
        <p className="text-sm text-ink-2">The ledger says <span className="num font-semibold text-ink">{fmtNum(group.netPcs)} pcs · {ct(group.netCt)} ct</span>{group.colour !== 'WHITE' && ` (${group.colour})`}. Enter what is actually there; the difference is saved as a correction dated today.</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="Actual pieces" hint={valid ? diff(dP, fmtNum(Math.abs(dP))) : undefined}><Input autoFocus type="number" step={1} className="num" value={pieces} onChange={e => { setPieces(e.target.value); setError(''); }} /></Field>
          <Field label="Actual carats" hint={valid ? diff(dC, ct(Math.abs(dC))) : undefined}><Input type="number" step="0.001" className="num" value={carats} onChange={e => { setCarats(e.target.value); setError(''); }} /></Field>
        </div>
        <Field label="Notes" className="mt-3"><Input value={notes} placeholder="Reason for the correction" onChange={e => setNotes(e.target.value)} /></Field>
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={saving}>Save correction</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Density of the history table inside the drawer: 32px header, 36px rows, no side padding at the edges. */
const H = 'h-8 px-1 text-xs font-medium text-ink-3';
const D = 'h-9 px-1 py-0';

/** Side panel for one stone (shape + size + colour): what is there, what it is worth, and every entry with the balance after it. */
export function StoneHistory({ id, entries, stock, onClose, onAdd, onShowEntries }: {
  id: string; entries: LedgerEntry[]; stock: Map<string, StockGroup>; onClose: () => void; onAdd: (p: EntryPreset) => void; onShowEntries: (g: Pick<StockGroup, 'shape' | 'size' | 'colour'>) => void;
}) {
  const [shape = '', size = '', colour = 'WHITE'] = id.split('|');
  const g = stock.get(id);
  const links = useOrderLinks();
  const valuer = useValuer();
  const [correcting, setCorrecting] = useState(false);
  const rows = useMemo(() => {
    const mine = entries.filter(e => e.shape === shape && sizeOf(e) === size && colourOf(e) === colour).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.id - b.id));
    const out: { e: LedgerEntry; bal: number }[] = [];
    for (const e of mine) out.push({ e, bal: (out[out.length - 1]?.bal ?? 0) + signedPcs(e) });
    return out.reverse();
  }, [entries, shape, size, colour]);
  const hit = valuer.hit(shape, size);
  const value = g ? valuer.value(g) : null;
  const state = g ? stockState(g) : 'zero';
  const stat = (label: string, v: React.ReactNode, sub?: React.ReactNode, tone?: string) => (
    <div className="min-w-0 px-3 py-2.5 first:pl-0">
      <p className="text-xs font-medium text-ink-3">{label}</p>
      <p className={cn('num truncate text-lg font-semibold leading-7 text-ink', tone)}>{v}</p>
      {sub != null && <p className="truncate text-xs text-ink-3">{sub}</p>}
    </div>
  );
  return (
    <>
      <Drawer open onClose={onClose} width="md"
        title={<><span>{shape}</span> <span className="code num">{size}</span></>}
        subtitle={`${colour === 'WHITE' ? 'White' : colour} · ${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}`}
        footer={<>
          <Button variant="ghost" className="mr-auto" icon={<ListFilter className="h-3.5 w-3.5" />} onClick={() => onShowEntries({ shape, size, colour })}><span><span className="hidden sm:inline">Open in </span>Entries</span></Button>
          {g && <Button icon={<PencilLine className="h-3.5 w-3.5" />} onClick={() => setCorrecting(true)}><span>Correct<span className="hidden sm:inline"> stock</span></span></Button>}
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => onAdd({ shape, size, colour })}>Add entry</Button>
        </>}>
        <div data-testid="stone-panel" data-stone-id={id}>
          <div className="grid grid-cols-3 divide-x divide-line border-b border-line pb-1">
            {stat('In stock', <>{fmtNum(g?.netPcs ?? 0)}<span className="ml-1 text-xs font-normal text-ink-3">pcs</span></>, STATE_LABEL[state], state === 'negative' ? 'text-danger!' : state === 'low' ? 'text-warn!' : undefined)}
            {stat('Weight', <>{ct(g?.netCt ?? 0)}<span className="ml-1 text-xs font-normal text-ink-3">ct</span></>, g && g.netPcs > 0 ? `${(g.netCt / g.netPcs).toFixed(4)} ct a stone` : undefined)}
            {stat('Value', value ? `${value.exact ? '' : '~'}${fmtINR(value.amount)}` : '—', value ? `${fmtINR(value.rate)} a carat${value.exact ? '' : ', nearest size'}` : 'No rate in the gauge')}
          </div>
          {g && (
            <div className="border-b border-line py-3">
              <div className="flex items-center justify-between text-xs text-ink-3">
                <span>Received <span className="num font-medium text-ink">{fmtNum(g.inPcs)}</span> pcs · <span className="num">{ct(g.inCt)}</span> ct</span>
                <span>Issued <span className="num font-medium text-ink">{fmtNum(g.outPcs)}</span> pcs · <span className="num">{ct(g.outCt)}</span> ct</span>
              </div>
              <LeftBar g={g} className="mt-2 h-1.5!" />
              <p className="mt-2 text-xs text-ink-3">
                {hit ? <>Gauge: <span className="num text-ink-2">{hit.caratPerStone} ct</span> a stone{hit.isExact ? '' : <> (nearest size <span className="code">{hit.matchedSizeStr}</span>)</>}.</> : <>This size is not in the <Link href="/gauge" className="text-ink-2 underline underline-offset-2 hover:text-ink">gauge</Link>, so weight is typed by hand and it has no value.</>}
              </p>
            </div>
          )}
          <h3 className="mb-1 mt-4 text-sm font-semibold text-ink">History</h3>
          {rows.length === 0 ? <p className="py-4 text-sm text-ink-3">No entries for this stone yet.</p> : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={cn(H, 'pl-0')}>Date</TableHead><TableHead className={H}>Type</TableHead><TableHead className={cn(H, 'text-right')}>Pieces</TableHead><TableHead className={cn(H, 'hidden text-right sm:table-cell')}>Carats</TableHead>
                  <TableHead className={cn(H, 'pl-4')}>Ref</TableHead><TableHead className={cn(H, 'pr-0 text-right')}>Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="[&_tr:last-child]:border-b">
                {rows.map(({ e, bal }) => {
                  const p = signedPcs(e), c = signedCt(e);
                  return (
                    <TableRow key={e.id} data-history={e.id} title={e.notes || undefined}>
                      <TableCell className={cn(D, 'num pl-0 text-ink-2')}>{fmtDate(e.date)}</TableCell>
                      <TableCell className={D}><TypeMark type={e.type} short /></TableCell>
                      <TableCell className={cn(D, 'num text-right font-medium')}>{sign(p, fmtNum(Math.abs(p)))}</TableCell>
                      <TableCell className={cn(D, 'num hidden text-right text-ink-2 sm:table-cell')}>{sign(c, ct(Math.abs(c)))}</TableCell>
                      <TableCell className={cn(D, 'max-w-[120px] truncate pl-4')}><RefLink value={e.ref} links={links} />{e.notes && <span className="ml-2 text-xs text-ink-3">{e.notes}</span>}</TableCell>
                      <TableCell className={cn(D, 'num pr-0 text-right font-medium', bal < 0 ? 'text-danger' : 'text-ink')}>{fmtNum(bal)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </Drawer>
      {correcting && g && <CorrectionModal group={g} onClose={() => setCorrecting(false)} />}
    </>
  );
}
