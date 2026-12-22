'use client';
import { useMemo } from 'react';
import { Undo2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtDateShort, fmtNum, todayInput, type LedgerData, type LedgerEntry, type StockGroup } from '@/lib/domain';
import { Button, Card, IconButton, Kbd, toast } from '@/components/kit';
import { EntryForm, type EntryPreset } from './EntryForm';
import { EntryRows, PanelHead, RefLink, Stone, TypeMark, byNewest, ct, ledgerActions, sign, signedCt, signedPcs, sizeOf, colourOf, useOrderLinks } from './shared';

export interface Session { ids: number[]; add: (id: number) => void; drop: (id: number) => void }

function useUndo(session: Session) {
  return async (e: LedgerEntry) => {
    try { await ledgerActions.remove(e.id); session.drop(e.id); toast.info('Entry removed'); } catch (err) { toast.error(err); }
  };
}

/**
 * The entry form in a panel. On the New entry tab it is the page; on every other tab it opens above the content
 * ("New entry" button or the N key) so stones can be added without leaving the list being looked at.
 */
export function EntryPanel({ ledger, stock, stockList, preset, session, onClose, className }: {
  ledger: LedgerData; stock: Map<string, StockGroup>; stockList: StockGroup[]; preset?: EntryPreset; session: Session; onClose?: () => void; className?: string;
}) {
  const links = useOrderLinks();
  const undo = useUndo(session);
  const mine = useMemo(() => { const ids = new Set(session.ids); return ledger.entries.filter(e => ids.has(e.id)).sort((a, b) => b.id - a.id); }, [ledger.entries, session.ids]);
  const shown = onClose ? mine.slice(0, 3) : [];
  return (
    <Card pad={false} className={cn(onClose && 'animate-rise-in', className)} data-testid="entry-panel">
      <PanelHead title="New entry" note={mine.length ? `${mine.length} added just now` : 'Received, issued or a correction'}>
        {onClose && <><Kbd className="hidden md:inline-flex">Esc</Kbd><IconButton label="Close the entry form" onClick={onClose}><X className="h-4 w-4" /></IconButton></>}
      </PanelHead>
      <EntryForm ledger={ledger} stock={stock} stockList={stockList} preset={preset} onSaved={e => session.add(e.id)} onFailed={session.drop} />
      {shown.length > 0 && (
        <ul className="divide-y divide-line border-t border-line" data-testid="session-list">
          {shown.map(e => {
            const p = signedPcs(e), c = signedCt(e);
            return (
              <li key={e.id} data-session-entry={e.id} className="flex animate-fade-in items-center gap-3 px-4 py-1.5 text-sm">
                <span className="w-[72px] shrink-0"><TypeMark type={e.type} short /></span>
                <Stone shape={e.shape} size={sizeOf(e)} colour={colourOf(e)} className="min-w-0 flex-1 truncate sm:flex-none sm:basis-56" />
                <span className="num w-16 shrink-0 text-right font-medium">{sign(p, fmtNum(Math.abs(p)))}</span>
                <span className="num hidden w-20 shrink-0 text-right text-ink-2 sm:block">{sign(c, ct(Math.abs(c)))} ct</span>
                <span className="hidden min-w-0 flex-1 items-center gap-3 truncate text-xs text-ink-3 sm:flex"><span className="num">{fmtDateShort(e.date)}</span><RefLink value={e.ref} links={links} className="text-xs" />{e.notes && <span className="truncate">{e.notes}</span>}</span>
                <Button size="xs" variant="ghost" icon={<Undo2 className="h-3 w-3" />} onClick={() => void undo(e)}>Undo</Button>
              </li>
            );
          })}
          {mine.length > shown.length && <li className="px-4 py-1.5 text-xs text-ink-3">and {mine.length - shown.length} more added just now</li>}
        </ul>
      )}
    </Card>
  );
}

/** Under the form on the New entry tab: what was just typed in (with Undo) and everything else dated today. */
export function SessionEntries({ ledger, session }: { ledger: LedgerData; session: Session }) {
  const links = useOrderLinks();
  const undo = useUndo(session);
  const today = todayInput();
  const list = useMemo(() => { const mine = new Set(session.ids); return ledger.entries.filter(e => mine.has(e.id) || e.date === today).sort((a, b) => (mine.has(b.id) ? 1 : 0) - (mine.has(a.id) ? 1 : 0) || (mine.has(a.id) ? b.id - a.id : byNewest(a, b))); }, [ledger.entries, session.ids, today]);
  return (
    <Card pad={false} className="overflow-hidden">
      <PanelHead title={session.ids.length ? 'Just added and today' : 'Today’s entries'} note={list.length || undefined} />
      {list.length === 0
        ? <p className="px-4 py-4 text-sm text-ink-3">Nothing entered today yet. Entries you save appear here, with Undo.</p>
        : <EntryRows entries={list} links={links}
            action={e => (session.ids.includes(e.id) ? <Button size="xs" variant="ghost" icon={<Undo2 className="h-3 w-3" />} onClick={() => void undo(e)}>Undo</Button> : null)} />}
    </Card>
  );
}
