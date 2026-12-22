'use client';
import { useMemo, useState } from 'react';
import { Download, PencilLine, Search } from 'lucide-react';
import { cn } from '@/lib/cn';
import { downloadCsv, fmtNum, todayInput, type LedgerEntry, type StockGroup } from '@/lib/domain';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Switch, toast } from '@/components/ui';
import { ct, newEntryId, ledgerActions } from './shared';

/** Count the stones, type what is really there: saves a CORRECTION entry for the difference. */
function CorrectionModal({ group, onClose }: { group: StockGroup; onClose: () => void }) {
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
        <p className="text-sm text-ink-2">The ledger says <span className="num font-semibold text-ink">{fmtNum(group.netPcs)} pcs · {ct(group.netCt)} ct</span>{group.colour !== 'WHITE' && ` (${group.colour})`}. Enter what is actually there.</p>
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

export function Stock({ stockList, get, set, openEntries }: { stockList: StockGroup[]; get: (k: string) => string; set: (patch: Record<string, string | null>) => void; openEntries: (g: StockGroup) => void }) {
  const shape = get('sshape'), hideZero = get('zero') === 'hide';
  const [text, setText] = useState(() => get('sq'));
  const [target, setTarget] = useState<StockGroup | null>(null);
  const shapes = useMemo(() => [...new Set(stockList.map(g => g.shape))].sort(), [stockList]);
  const rows = useMemo(() => {
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return stockList.filter(g => (!shape || g.shape === shape) && (!hideZero || g.netPcs !== 0) && words.every(w => `${g.shape} ${g.size} ${g.colour}`.toLowerCase().includes(w)));
  }, [stockList, shape, hideZero, text]);
  const t = useMemo(() => rows.reduce((a, g) => ({ inPcs: a.inPcs + g.inPcs, outPcs: a.outPcs + g.outPcs, netPcs: a.netPcs + g.netPcs, inCt: a.inCt + g.inCt, outCt: a.outCt + g.outCt, netCt: a.netCt + g.netCt }),
    { inPcs: 0, outPcs: 0, netPcs: 0, inCt: 0, outCt: 0, netCt: 0 }), [rows]);
  const negative = rows.filter(g => g.netPcs < 0).length;
  const exportCsv = () => downloadCsv(`diamond-stock-${todayInput()}.csv`, [['Shape', 'Size', 'Colour', 'In pcs', 'Out pcs', 'Net pcs', 'In ct', 'Out ct', 'Net ct'],
    ...rows.map(g => [g.shape, g.size, g.colour, g.inPcs, g.outPcs, g.netPcs, ct(g.inCt), ct(g.outCt), ct(g.netCt)]),
    ['Total', '', '', t.inPcs, t.outPcs, t.netPcs, ct(t.inCt), ct(t.outCt), ct(t.netCt)]]);

  return (
    <div className="space-y-3">
      <Card className="!p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input className="min-w-[200px] flex-1 md:max-w-xs" prefix={<Search />} value={text} placeholder="Search shape, size or colour…" aria-label="Search stock" onChange={e => { setText(e.target.value); set({ sq: e.target.value }); }} />
          <Select className="w-40" aria-label="Shape" value={shape} onChange={e => set({ sshape: e.target.value })} placeholder="All shapes" options={shape && !shapes.includes(shape) ? [shape, ...shapes] : shapes} />
          <Switch checked={hideZero} onChange={v => set({ zero: v ? 'hide' : null })} label={<span className="text-sm text-ink-2">Hide zero</span>} />
          <span className="ml-auto flex items-center gap-3 text-sm text-ink-3">
            {negative > 0 && <Badge tone="danger" dot>{negative} below zero</Badge>}
            <span className="num">{fmtNum(rows.length)} of {fmtNum(stockList.length)} stones</span>
            <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} disabled={!rows.length} onClick={exportCsv}>Export CSV</Button>
          </span>
        </div>
      </Card>
      <Card pad={false} className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={<Search />} title={stockList.length ? 'No stone matches' : 'No stock yet'} description={stockList.length ? 'Try a different search, or show zero stock again.' : 'Stock is worked out from the ledger entries.'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table min-w-[860px]">
              <thead>
                <tr>
                  <th>Shape</th><th>Size</th><th>Colour</th><th className="r">In pcs</th><th className="r">Out pcs</th><th className="r">Net pcs</th>
                  <th className="r">In ct</th><th className="r">Out ct</th><th className="r">Net ct</th><th>Status</th><th className="!sticky right-0 w-px border-l border-line" />
                </tr>
              </thead>
              <tbody>
                {rows.map(g => {
                  const neg = g.netPcs < 0;
                  return (
                    <tr key={`${g.shape}|${g.size}|${g.colour}`} data-stock={`${g.shape}|${g.size}|${g.colour}`} tabIndex={0} title="Show the entries for this stone"
                      className={cn('cursor-pointer', neg && '[&>td]:bg-danger-soft/50')} onClick={() => openEntries(g)} onKeyDown={e => { if (e.key === 'Enter') openEntries(g); }}>
                      <td className="font-medium">{g.shape}</td>
                      <td className="code num">{g.size || '—'}</td>
                      <td className="text-ink-2">{g.colour}</td>
                      <td className="r text-ink-2">{fmtNum(g.inPcs)}</td>
                      <td className="r text-ink-2">{fmtNum(g.outPcs)}</td>
                      <td className={cn('r font-semibold', neg ? 'text-danger' : g.netPcs === 0 ? 'text-ink-3' : 'text-ink')}>{fmtNum(g.netPcs)}</td>
                      <td className="r text-ink-2">{ct(g.inCt)}</td>
                      <td className="r text-ink-2">{ct(g.outCt)}</td>
                      <td className={cn('r font-medium', g.netCt < 0 ? 'text-danger' : 'text-ink')}>{ct(g.netCt)}</td>
                      <td>{neg ? <Badge tone="danger">Below zero</Badge> : g.netPcs === 0 ? <Badge>None left</Badge> : <Badge tone="ok">In stock</Badge>}</td>
                      <td className={cn('sticky right-0 border-l border-line !py-1', neg ? '!bg-danger-soft' : '!bg-surface')} onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
                        <Button size="xs" variant="ghost" icon={<PencilLine className="h-3 w-3" />} onClick={() => setTarget(g)}>Correct</Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="[&>td]:border-t [&>td]:border-line-strong [&>td]:bg-sunken [&>td]:font-semibold">
                  <td colSpan={3}>Total</td>
                  <td className="r">{fmtNum(t.inPcs)}</td><td className="r">{fmtNum(t.outPcs)}</td><td className={cn('r', t.netPcs < 0 && 'text-danger')}>{fmtNum(t.netPcs)}</td>
                  <td className="r">{ct(t.inCt)}</td><td className="r">{ct(t.outCt)}</td><td className="r">{ct(t.netCt)}</td><td /><td className="sticky right-0 border-l border-line" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
      {target && <CorrectionModal group={target} onClose={() => setTarget(null)} />}
    </div>
  );
}
