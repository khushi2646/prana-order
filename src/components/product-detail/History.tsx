'use client';
import { useMemo, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { daysFromToday, fmtCt, fmtDate, plural, type ChangelogEntry, type GoldWeights, type Product, type StoneLine } from '@/lib/domain';
import { Badge, Button } from '@/components/kit';
import { goldText, lineTotals } from './editor';
import { Panel } from './fields';

const FIELD_LABEL: Record<string, string> = {
  designNumber: 'Design number', category: 'Category', categoryCode: 'Category code', style: 'Style', styleCode: 'Style code', queueCode: 'Queue code',
  size: 'Size', cadImageUrl: 'CAD image', referenceImageUrl: 'Reference image', goldWeights: 'Gold weights', rhodiumInstruction: 'Rhodium instruction', status: 'Status',
  remarks: 'Remarks', additionalImages: 'More images', lookSize: 'Look size', name: 'Version name', styles: 'Style tags', distinctiveness: 'Distinctiveness',
  totalDiamondWeight: 'Total diamond weight', totalDiamondPcs: 'Total diamond pieces', totalColourStoneWeight: 'Total colour-stone weight', totalColourstonePcs: 'Total colour-stone pieces',
};
const human = (s: string) => FIELD_LABEL[s] ?? s.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, c => c.toUpperCase());
const blank = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && Object.values(v as object).every(x => x == null));
const V = ({ children }: { children: ReactNode }) => <span className="font-medium text-ink">{children}</span>;
const Old = ({ children }: { children: ReactNode }) => <span className="text-ink-3 line-through decoration-ink-3/50">{children}</span>;
const show = (v: unknown): string => {
  if (typeof v === 'number') return String(+v.toFixed(6));
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return v.map(show).join(', ');
  if (typeof v === 'object' && v) return Object.entries(v).filter(([, x]) => x != null).map(([k, x]) => `${human(k).toLowerCase()} ${show(x)}`).join(', ');
  const s = String(v); return s.length > 90 ? `${s.slice(0, 90)}…` : s;
};

/** One changelog entry as a short line: what changed, the old value struck through, the new value. */
function sentence(e: ChangelogEntry): { where?: string; text: ReactNode } {
  const m = e.field.match(/^v(\d+)\.(.+)$/);
  const where = m ? `V${m[1]}` : undefined;
  const field = m ? m[2] : e.field;
  const { oldValue: a, newValue: b } = e;

  if (field === 'stoneLines') {
    const x = Array.isArray(a) ? (a as StoneLine[]) : [], y = Array.isArray(b) ? (b as StoneLine[]) : [];
    const tx = lineTotals(x), ty = lineTotals(y);
    const bits: string[] = [];
    if (x.length === 0) return { where, text: <>Stone lines added <V>{[plural(y.length, 'line'), ty.dP ? `${fmtCt(ty.dW)} in ${ty.dP} diamond pcs` : '', ty.cP ? `${ty.cP} colour-stone pcs` : ''].filter(Boolean).join(', ')}</V></> };
    if (x.length !== y.length) bits.push(`${plural(x.length, 'line')} to ${y.length}`);
    if (tx.dW !== ty.dW) bits.push(`diamonds ${fmtCt(tx.dW)} to ${fmtCt(ty.dW)}`);
    if (tx.dP !== ty.dP) bits.push(`${tx.dP} to ${ty.dP} diamond pcs`);
    if (tx.cW !== ty.cW || tx.cP !== ty.cP) bits.push(`colour stones ${fmtCt(tx.cW)} / ${tx.cP} pcs to ${fmtCt(ty.cW)} / ${ty.cP} pcs`);
    return { where, text: <>Stone lines {y.length === 0 ? 'removed' : 'changed'}{bits.length > 0 ? <> <V>{bits.join(', ')}</V></> : x.length && y.length ? ' (shape, size or notes edited)' : ''}</> };
  }
  if (field === 'versions') return { where, text: typeof b === 'string' ? b : 'Versions changed' };
  if (field === 'goldWeights') {
    const x = goldText(a as GoldWeights), y = goldText(b as GoldWeights);
    return { where, text: !x ? <>Gold weights <V>{y || '—'}</V></> : !y ? <>Gold weights cleared <Old>{x}</Old></> : <>Gold weights <Old>{x}</Old> <V>{y}</V></> };
  }
  if (field === 'additionalImages') {
    const x = Array.isArray(a) ? a.length : 0, y = Array.isArray(b) ? b.length : 0;
    return { where, text: y > x ? `${plural(y - x, 'image')} added` : y < x ? `${plural(x - y, 'image')} removed` : 'Images changed' };
  }
  if (field === 'cadImageUrl' || field === 'referenceImageUrl') {
    const label = human(field);
    return { where, text: blank(a) ? `${label} added` : blank(b) ? `${label} removed` : `${label} replaced` };
  }
  const label = human(field);
  if (blank(a)) return { where, text: <>{label} <V>{show(b)}</V></> };
  if (blank(b)) return { where, text: <>{label} cleared <Old>{show(a)}</Old></> };
  return { where, text: <>{label} <Old>{show(a)}</Old> <V>{show(b)}</V></> };
}

const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayLabel = (iso: string) => { const n = daysFromToday(iso); return n === 0 ? 'Today' : n === -1 ? 'Yesterday' : fmtDate(iso); };
const dayKey = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

/** Every recorded change, newest first, grouped by day. */
export function HistoryPanel({ product }: { product: Product }) {
  const [all, setAll] = useState(false);
  const entries = useMemo(() => [...(product.changelog ?? [])].reverse(), [product.changelog]);
  const LIMIT = 12;
  const shown = all ? entries : entries.slice(0, LIMIT);
  const days = useMemo(() => {
    const out: { key: string; label: string; items: ChangelogEntry[] }[] = [];
    for (const e of shown) { const k = dayKey(e.changedAt); const last = out[out.length - 1]; if (last?.key === k) last.items.push(e); else out.push({ key: k, label: dayLabel(e.changedAt), items: [e] }); }
    return out;
  }, [shown]);
  const end = all || entries.length <= LIMIT;

  return (
    <Panel id="history" title="History" note={entries.length ? plural(entries.length, 'change') : 'no changes yet'}>
      <div className="px-4 py-3">
        {days.map(d => (
          <div key={d.key} className="grid grid-cols-[76px_minmax(0,1fr)] gap-x-3 sm:grid-cols-[96px_minmax(0,1fr)]">
            <p className="pt-1 text-xs font-medium text-ink-3">{d.label}</p>
            <ol className="relative border-l border-line pb-2">
              {d.items.map((e, i) => {
                const s = sentence(e);
                const t = new Date(e.changedAt);
                return (
                  <li key={`${e.changedAt}-${e.field}-${i}`} className="relative flex items-baseline gap-2 py-1 pl-4">
                    <span className="absolute -left-[3.5px] top-[11px] h-1.5 w-1.5 rounded-full bg-line-strong" />
                    <p className="min-w-0 flex-1 text-sm leading-5 text-ink-2">
                      {s.where && <Badge className="mr-1.5 h-4 rounded-sm px-1 align-[1px]">{s.where}</Badge>}
                      {s.text}
                    </p>
                    <span className="num shrink-0 text-2xs text-ink-3">{Number.isNaN(t.getTime()) ? '' : timeFmt.format(t)}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
        {end && (
          <div className="grid grid-cols-[76px_minmax(0,1fr)] gap-x-3 sm:grid-cols-[96px_minmax(0,1fr)]">
            <p className="pt-1 text-xs font-medium text-ink-3">{dayLabel(product.createdAt)}</p>
            <ol className={cn('relative border-l', entries.length ? 'border-line' : 'border-transparent')}>
              <li className="relative py-1 pl-4 text-sm leading-5 text-ink-2"><span className="absolute -left-[3.5px] top-[11px] h-1.5 w-1.5 rounded-full bg-ink" />Product added to the catalogue</li>
            </ol>
          </div>
        )}
        {!end && <Button size="xs" variant="ghost" className="-ml-2 mt-1 text-ink-3" onClick={() => setAll(true)}>Show all {entries.length} changes</Button>}
      </div>
    </Panel>
  );
}
