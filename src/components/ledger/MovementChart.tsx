'use client';
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { fmtNum, toDateInput, type LedgerEntry } from '@/lib/domain';
import { ct } from './shared';

export type Unit = 'pcs' | 'ct';
interface Bucket { key: string; label: string; title: string; inPcs: number; outPcs: number; inCt: number; outCt: number }

const dShort = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const mShort = new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit' });
const monday = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

/** Received and issued per week (per month once the ledger covers more than half a year), up to today, empty periods included. */
export function movement(entries: LedgerEntry[]): { buckets: Bucket[]; by: 'week' | 'month' } {
  const dates = entries.map(e => e.date).filter(Boolean).sort();
  if (!dates.length) return { buckets: [], by: 'week' };
  const first = new Date(`${dates[0]}T00:00:00`), now = new Date();
  const weeks = Math.round((monday(now).getTime() - monday(first).getTime()) / (7 * 864e5)) + 1;
  const by = weeks > 26 ? 'month' : 'week';
  const buckets: Bucket[] = [], index = new Map<string, Bucket>();
  const push = (key: string, label: string, title: string) => { const b = { key, label, title, inPcs: 0, outPcs: 0, inCt: 0, outCt: 0 }; buckets.push(b); index.set(key, b); };
  if (by === 'week') {
    for (let d = monday(first); d <= now; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) {
      const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6);
      push(toDateInput(d), dShort.format(d), `${dShort.format(d)} to ${dShort.format(end)}`);
    }
  } else {
    const start = new Date(Math.max(new Date(first.getFullYear(), first.getMonth(), 1).getTime(), new Date(now.getFullYear(), now.getMonth() - 11, 1).getTime()));
    for (let d = start; d <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) push(toDateInput(d).slice(0, 7), mShort.format(d), new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(d));
  }
  for (const e of entries) {
    if (!e.date) continue;
    const b = index.get(by === 'week' ? toDateInput(monday(new Date(`${e.date}T00:00:00`))) : e.date.slice(0, 7));
    if (!b) continue;
    const p = e.pieces || 0, c = e.carats || 0;
    if (e.type === 'IN') { b.inPcs += p; b.inCt += c; }
    else if (e.type === 'OUT') { b.outPcs += p; b.outCt += c; }
    else { if (p >= 0) b.inPcs += p; else b.outPcs += -p; if (c >= 0) b.inCt += c; else b.outCt += -c; }
  }
  return { buckets, by };
}

export const SERIES = [
  { key: 'in', label: 'Received', color: 'var(--info)' },
  { key: 'out', label: 'Issued', color: 'var(--warn)' },
] as const;
const config = { in: { label: 'Received', color: 'var(--info)' }, out: { label: 'Issued', color: 'var(--warn)' } } satisfies ChartConfig;

/** Grouped bars on one axis: what came in and what went out, period by period. */
export function MovementChart({ buckets, unit }: { buckets: Bucket[]; unit: Unit }) {
  const data = useMemo(() => buckets.map(b => ({ ...b, in: unit === 'pcs' ? b.inPcs : +b.inCt.toFixed(3), out: unit === 'pcs' ? b.outPcs : +b.outCt.toFixed(3) })), [buckets, unit]);
  // Round axis steps (1, 2 or 5 × a power of ten) so the grid lines are numbers people read at a glance.
  const top = Math.max(0, ...data.map(d => Math.max(d.in, d.out)));
  const raw = (top || 1) / 4, pow = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(v => v >= raw) ?? raw;
  const ticks = Array.from({ length: Math.ceil((top || 1) / step) + 1 }, (_, i) => +(i * step).toFixed(6));
  const val = (n: number) => (unit === 'pcs' ? `${fmtNum(n)} pcs` : `${ct(n)} ct`);
  return (
    <ChartContainer config={config} className="absolute inset-0 aspect-auto size-full" role="img" aria-label={`Stones received and issued per period, in ${unit === 'pcs' ? 'pieces' : 'carats'}`}>
      <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%" accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} tickMargin={6} />
        <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={44} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={(n: number) => (n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n))} />
        <ChartTooltip cursor={{ fill: 'var(--muted)' }} isAnimationActive={false}
          content={<ChartTooltipContent className="min-w-44 shadow-pop"
            labelFormatter={(_, items) => (items?.[0]?.payload as Bucket | undefined)?.title ?? ''}
            formatter={(value, name, item, index) => {
              const b = item.payload as Bucket & { in: number; out: number }, net = b.in - b.out;
              return (
                <div className="grid w-full gap-1.5">
                  <div className="flex w-full items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: item.color }} />
                    <span className="flex-1 text-muted-foreground">{config[name as keyof typeof config]?.label ?? name}</span>
                    <span className="num font-medium text-foreground">{val(Number(value))}</span>
                  </div>
                  {index === 1 && <div className="flex w-full justify-between gap-6 border-t pt-1.5 text-muted-foreground"><span>Net</span><span className="num">{net > 0 ? '+' : net < 0 ? '−' : ''}{val(Math.abs(net))}</span></div>}
                </div>
              );
            }} />} />
        <Bar dataKey="in" fill="var(--color-in)" radius={[3, 3, 0, 0]} maxBarSize={16} isAnimationActive={false} />
        <Bar dataKey="out" fill="var(--color-out)" radius={[3, 3, 0, 0]} maxBarSize={16} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}
