'use client';
import { Fragment } from 'react';
import { Check, Gem, Palette } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtCt, fmtNum } from '@/lib/domain';
import { Badge, Card, SectionTitle } from '@/components/ui';
import { SECTION_TITLE, refText, type CheckLine, type Section } from './logic';

/** One section of the result (diamonds, or coloured stones and coloured diamonds). */
export function ResultSection({ section, lines, total, showWeight }: { section: Section; lines: CheckLine[]; total: number; showWeight: boolean }) {
  const short = lines.filter(l => l.shortfall > 0).length;
  const cols = showWeight ? 8 : 7;
  return (
    <Card pad={false} className="overflow-hidden print:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5">
        <SectionTitle className="mb-0" count={total}>
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-sunken text-ink-3">{section === 'diamond' ? <Gem className="h-3.5 w-3.5" /> : <Palette className="h-3.5 w-3.5" />}</span>
          {SECTION_TITLE[section]}
        </SectionTitle>
        {total > 0 && (short > 0 ? <Badge tone="danger" dot>{short} short</Badge> : <Badge tone="ok"><Check className="h-3 w-3" />All in stock</Badge>)}
      </div>
      {lines.length === 0 ? (
        <p className="px-4 pb-4 pt-2 text-sm text-ink-3">{total === 0 ? 'Nothing needed in this section.' : 'Everything in this section is in stock.'}</p>
      ) : (
        <div className="mt-3 overflow-x-auto border-t border-line">
          <table className="table min-w-[720px]">
            <thead>
              <tr>
                <th>Shape</th><th>Size</th><th>Colour</th><th className="r">Required</th>
                {showWeight && <th className="r">Req. weight</th>}
                <th className="r">In stock</th><th>Status</th><th className="w-[36%]">References</th>
              </tr>
            </thead>
            <tbody>
              {lines.map(l => {
                const ok = l.shortfall === 0, none = l.available <= 0;
                return (
                  <Fragment key={l.key}>
                    <tr data-stone={l.key}>
                      <td className="font-medium">{l.shape || '—'}</td>
                      <td className="code num">{l.size || '—'}</td>
                      <td className="text-ink-2">{l.colour}</td>
                      <td className="r font-medium">{fmtNum(l.required)}</td>
                      {showWeight && <td className="r text-ink-2">{fmtCt(l.weight)}</td>}
                      <td className={cn('r font-semibold', ok ? 'text-ok' : none ? 'text-danger' : 'text-warn')}>{fmtNum(l.available)}</td>
                      <td>{ok ? <Badge tone="ok"><Check className="h-3 w-3" />In stock</Badge> : <span className="num whitespace-nowrap text-sm font-semibold text-danger">Short by {fmtNum(l.shortfall)}</span>}</td>
                      <td className="text-xs leading-relaxed text-ink-2">{l.refs.length ? l.refs.map(refText).join(', ') : '—'}</td>
                    </tr>
                    {!ok && l.substitutes.length > 0 && (
                      <tr>
                        <td colSpan={cols} className="!bg-gold-soft/40 !py-1.5 !pl-8">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-2xs font-semibold uppercase tracking-[0.06em] text-gold">Other {l.shape} sizes in stock</span>
                            {l.substitutes.map(s => (
                              <span key={s.size} className="inline-flex items-center gap-1 rounded-full border border-gold/25 bg-surface px-2 py-0.5 text-xs text-ink-2">
                                <span className="code font-semibold text-ink">{s.size}</span><span className="num">{fmtNum(s.available)} pcs</span>
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
