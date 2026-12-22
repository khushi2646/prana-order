'use client';
import { Fragment, useState } from 'react';
import Link from 'next/link';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefetchOrder, prefetchProduct } from '@/lib/client';
import { fmtCt, fmtINR, fmtNum, plural } from '@/lib/domain';
import { Button, Card, Tip } from '@/components/kit';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { R, TD, TH } from '@/components/ledger/shared';
import { SECTION_TITLE, nearestFirst, type CheckLine, type CheckRef, type LineCost, type Section } from './logic';

const REFS_SHOWN = 2;

/** In stock against required: a full green bar when covered, otherwise the covered part in ink on a red track. */
function CoverBar({ line, className }: { line: CheckLine; className?: string }) {
  const ok = line.shortfall === 0;
  const pct = line.required > 0 ? Math.max(0, Math.min(100, (line.available / line.required) * 100)) : 100;
  return (
    <span className={cn('flex h-1.5 overflow-hidden rounded-full', ok ? 'bg-line' : 'bg-danger-soft', className)} role="img"
      aria-label={`${fmtNum(Math.max(0, line.available))} of ${fmtNum(line.required)} in stock`}>
      <span className={cn('rounded-full', ok ? 'bg-ok' : 'bg-ink')} style={{ width: `${pct}%` }} />
    </span>
  );
}

function RefLink({ r }: { r: CheckRef }) {
  const product = r.productId
    ? <Link href={`/products/${r.productId}`} onMouseEnter={() => prefetchProduct(r.productId!)} className={cn('code hover:underline', r.orderId ? 'text-ink-2 hover:text-ink' : 'font-medium text-ink')}>{r.productCode}</Link>
    : <span className="code text-ink-2">{r.productCode}</span>;
  return (
    <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
      {r.orderId && (r.orderKey
        ? <Link href={`/orders/${r.orderKey}`} onMouseEnter={() => prefetchOrder(r.orderKey!)} className="code font-medium text-ink hover:underline">{r.orderId}</Link>
        : <span className="code font-medium text-ink">{r.orderId}</span>)}
      {product}
      <span className="num text-ink-3">×{fmtNum(r.pieces)}</span>
    </span>
  );
}

function Refs({ refs, limit }: { refs: CheckRef[]; limit?: number }) {
  if (!refs.length) return <span className="text-ink-3">—</span>;
  const list = limit ? refs.slice(0, limit) : refs;
  return (
    <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs">
      {list.map((r, i) => <RefLink key={i} r={r} />)}
      {limit != null && refs.length > limit && <span className="num text-ink-3">+{refs.length - limit} more</span>}
    </span>
  );
}

function CostCell({ line, cost }: { line: CheckLine; cost?: LineCost }) {
  if (line.shortfall === 0) return <span className="text-ink-3">—</span>;
  if (!cost || cost.cost == null) {
    return <Tip label={line.section === 'coloured' ? 'Gauge rates are for white diamonds, so coloured stones are not priced.' : cost?.carats != null ? 'The gauge has no rate for this size.' : 'This shape and size is not in the gauge.'}><span className="cursor-help text-ink-3">No rate</span></Tip>;
  }
  const text = <span className="num text-ink-2">{cost.nearest ? '≈ ' : ''}{fmtINR(cost.cost)}</span>;
  return cost.nearest ? <Tip label={`Estimated from the nearest gauge size, ${cost.nearest}.`}><span className="cursor-help">{text}</span></Tip> : text;
}

/** The quiet second row: other sizes of the same stone that are in stock, and the full list of references. */
function Detail({ line }: { line: CheckLine }) {
  const subs = nearestFirst(line);
  return (
    <div className="space-y-2 text-xs">
      {subs.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="text-ink-3">Other {line.shape} sizes in stock{line.colour !== 'WHITE' ? ` (${line.colour})` : ''}, nearest first</span>
          {subs.map(s => (
            <span key={s.size} data-sub={s.size} className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="code font-medium text-ink">{s.size}</span>
              <span className={cn('num', s.available >= line.shortfall ? 'text-ok' : 'text-ink-3')}>{fmtNum(s.available)} pcs</span>
            </span>
          ))}
        </div>
      )}
      {line.refs.length > REFS_SHOWN && (
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 print:hidden">
          <span className="text-ink-3">Needed by</span>
          <Refs refs={line.refs} />
        </div>
      )}
    </div>
  );
}

const canExpand = (l: CheckLine) => l.substitutes.length > 0 || l.refs.length > REFS_SHOWN;
const expandLabel = (l: CheckLine) => (l.substitutes.length ? plural(l.substitutes.length, 'other size') : 'All references');

/** One section of the result (diamonds, or coloured stones and coloured diamonds). */
export function ResultSection({ section, lines, total, showWeight, costs }: { section: Section; lines: CheckLine[]; total: number; showWeight: boolean; costs: Map<string, LineCost> }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const toggle = (key: string) => setOpen(s => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const short = lines.filter(l => l.shortfall > 0);
  const shortPcs = short.reduce((n, l) => n + l.shortfall, 0);
  const cols = showWeight ? 11 : 10;

  return (
    <Card pad={false} className="print:overflow-visible print:break-inside-auto" data-section={section}>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-4 py-2">
        <h2 className="flex items-baseline gap-2 text-sm font-semibold text-ink">{SECTION_TITLE[section]}<span className="num text-xs font-normal text-ink-3">{plural(total, 'line')}</span></h2>
        {total > 0 && (short.length > 0
          ? <span className="num text-xs font-medium text-danger">{short.length} short · {fmtNum(shortPcs)} pcs to buy</span>
          : <span className="flex items-center gap-1 text-xs font-medium text-ok"><Check className="h-3.5 w-3.5" />All in stock</span>)}
      </div>

      {lines.length === 0 ? (
        <p className="px-4 py-4 text-sm text-ink-3">{total === 0 ? 'Nothing needed in this section.' : 'Everything in this section is in stock.'}</p>
      ) : (
        <>
          {/* Desktop and print: one dense row per stone */}
          <div className="hidden md:block print:block">
            <Table className="min-w-[940px] print:min-w-0">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={TH}>Shape</TableHead><TableHead className={TH}>Size</TableHead><TableHead className={TH}>Colour</TableHead><TableHead className={cn(TH, 'w-36 print:hidden')}>Cover</TableHead><TableHead className={cn(TH, R)}>Required</TableHead>
                  {showWeight && <TableHead className={cn(TH, R)}>Req. weight</TableHead>}
                  <TableHead className={cn(TH, R)}>In stock</TableHead><TableHead className={cn(TH, R)}>Short</TableHead><TableHead className={cn(TH, R, 'print:hidden')}>Est. cost</TableHead><TableHead className={TH}>References</TableHead><TableHead className={cn(TH, 'w-px print:hidden')} />
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map(l => {
                  const ok = l.shortfall === 0, isOpen = open.has(l.key), more = canExpand(l);
                  return (
                    <Fragment key={l.key}>
                      <TableRow data-stone={l.key} className={cn(isOpen && 'border-b-transparent')}>
                        <TableCell className={cn(TD, 'font-medium')}>{l.shape || '—'}</TableCell>
                        <TableCell className={cn(TD, 'code num')}>{l.size || '—'}</TableCell>
                        <TableCell className={cn(TD, l.colour === 'WHITE' ? 'text-ink-3' : 'text-ink-2')}>{l.colour}</TableCell>
                        <TableCell className={cn(TD, 'print:hidden')}><CoverBar line={l} /></TableCell>
                        <TableCell className={cn(TD, R)}>{fmtNum(l.required)}</TableCell>
                        {showWeight && <TableCell className={cn(TD, R, 'text-ink-2')}>{fmtCt(l.weight)}</TableCell>}
                        <TableCell className={cn(TD, R, ok ? 'text-ink' : l.available <= 0 ? 'text-danger' : 'text-ink')}>{fmtNum(l.available)}</TableCell>
                        <TableCell className={cn(TD, R)}>{ok ? <Check className="ml-auto h-3.5 w-3.5 text-ok" aria-label="In stock" /> : <span className="font-semibold text-danger">{fmtNum(l.shortfall)}</span>}</TableCell>
                        <TableCell className={cn(TD, R, 'print:hidden')}><CostCell line={l} cost={costs.get(l.key)} /></TableCell>
                        <TableCell className={cn(TD, 'whitespace-normal')}><span className="print:hidden"><Refs refs={l.refs} limit={REFS_SHOWN} /></span><span className="hidden print:block"><Refs refs={l.refs} /></span></TableCell>
                        <TableCell className={cn(TD, 'pl-0 text-right print:hidden')}>
                          {more && (
                            <Button variant="ghost" size="xs" aria-expanded={isOpen} data-expand onClick={() => toggle(l.key)} className="px-1.5 font-normal text-ink-3"
                              iconRight={<ChevronDown className={cn('size-3.5 transition-transform', isOpen && 'rotate-180')} />}>
                              {expandLabel(l)}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                      {more && (
                        <TableRow data-detail={l.key} className={cn('hover:bg-transparent', !isOpen && 'hidden', l.substitutes.length > 0 && 'print:table-row')}>
                          <TableCell colSpan={cols} className="h-auto px-3 pt-0 pb-2.5 whitespace-normal"><Detail line={l} /></TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Phone: two-line cards */}
          <ul className="divide-y divide-line md:hidden print:hidden">
            {lines.map(l => {
              const ok = l.shortfall === 0, isOpen = open.has(l.key), more = canExpand(l), cost = costs.get(l.key);
              return (
                <li key={l.key} data-stone-card={l.key} className="px-4 py-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-sm"><span className="font-medium text-ink">{l.shape || '—'}</span> <span className="code num">{l.size}</span>{l.colour !== 'WHITE' && <span className="text-ink-3"> · {l.colour}</span>}</span>
                    {ok ? <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-ok"><Check className="h-3.5 w-3.5" />In stock</span>
                      : <span className="num shrink-0 text-sm font-semibold text-danger">short {fmtNum(l.shortfall)}</span>}
                  </div>
                  <CoverBar line={l} className="mt-1.5" />
                  <div className="num mt-1.5 flex items-baseline justify-between gap-3 text-xs text-ink-3">
                    <span>{fmtNum(l.available)} of {fmtNum(l.required)} in stock{showWeight && l.weight ? ` · ${fmtCt(l.weight)}` : ''}</span>
                    {!ok && cost?.cost != null && <span>{cost.nearest ? '≈ ' : ''}{fmtINR(cost.cost)}</span>}
                  </div>
                  <div className="mt-1.5 flex items-start justify-between gap-3">
                    <Refs refs={l.refs} limit={REFS_SHOWN} />
                    {more && (
                      <Button variant="ghost" size="xs" aria-expanded={isOpen} onClick={() => toggle(l.key)} className="-mr-1.5 shrink-0 px-1.5 font-normal text-ink-3"
                        iconRight={<ChevronDown className={cn('size-3.5 transition-transform', isOpen && 'rotate-180')} />}>
                        {expandLabel(l)}
                      </Button>
                    )}
                  </div>
                  {more && isOpen && <div className="mt-2"><Detail line={l} /></div>}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}
