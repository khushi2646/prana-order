'use client';
import { useMemo } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceDot, ReferenceLine, XAxis, YAxis } from 'recharts';
import { Card } from '@/components/kit';
import { ChartContainer, ChartTooltip, type ChartConfig } from '@/components/ui/chart';
import { fmtCarat } from './lib';

export interface CurvePoint { id: string; x: number; y: number; label: string; odd?: boolean }
export interface CurveMark { x: number; y: number; label: string; exact: boolean }

const lg = Math.log10;
const config = { y: { label: 'Carat per stone', color: 'var(--foreground)' } } satisfies ChartConfig;
/** 1, 2, 5 steps inside [lo, hi], thinned to at most `max` labels. */
function ticks(lo: number, hi: number, max: number) {
  const out: number[] = [];
  for (let p = Math.floor(lg(lo)); p <= Math.ceil(lg(hi)); p++) for (const m of [1, 2, 5]) { const v = +(m * 10 ** p).toPrecision(3); if (v >= lo && v <= hi) out.push(v); }
  const lead = (v: number) => String(v).replace(/[0.]/g, '')[0];
  let list = out;
  if (list.length > max) list = out.filter(v => lead(v) !== '2');
  if (list.length > max) list = list.filter(v => lead(v) === '1');
  return list;
}
/** A little room either side on a ratio scale. */
const pad = (lo: number, hi: number): [number, number] => { const d = (lg(hi) - lg(lo) || 0.3) * 0.05; return [10 ** (lg(lo) - d), 10 ** (lg(hi) + d)]; };

/**
 * Carat weight against size, both on a ratio scale, where a consistent gauge falls on a straight line.
 * It is here to catch slips: a weight typed wrong sits visibly off the line. Click a point to jump to its row.
 */
export function GaugeCurve({ title, xUnit, points, mark, onPick }:
  { title: string; xUnit: string; points: CurvePoint[]; mark?: CurveMark | null; onPick: (id: string) => void }) {
  const g = useMemo(() => {
    const data = points.filter(p => p.x > 0 && p.y > 0).sort((a, b) => a.x - b.x);
    if (data.length < 2) return null;
    const all = mark && mark.x > 0 && mark.y > 0 ? [...data, mark] : data;
    const xd = pad(Math.min(...all.map(p => p.x)), Math.max(...all.map(p => p.x)));
    const yd = pad(Math.min(...all.map(p => p.y)), Math.max(...all.map(p => p.y)));
    return { data, xd, yd, xt: ticks(xd[0], xd[1], 6), yt: ticks(yd[0], yd[1], 5) };
  }, [points, mark]);
  const odd = points.filter(p => p.odd).length;
  const marked = mark && mark.x > 0 && mark.y > 0 ? mark : null;

  return (
    <Card pad={false} className="flex min-w-0 flex-col">
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b px-4">
        <h2 className="truncate text-sm font-semibold text-foreground">{title}</h2>
        <p className="num shrink-0 text-xs text-muted-foreground">
          {marked ? <><span className="font-medium text-foreground">{marked.label}</span> {marked.exact ? 'marked' : 'would sit here'}</>
            : odd ? <span className="text-warn">{odd} off the line</span> : 'Click a point to see its row'}
        </p>
      </div>
      {g ? (
        <ChartContainer config={config} className="aspect-auto h-[136px] w-full px-1 pt-2" role="img" aria-label={`${title}. ${points.length} sizes${odd ? `, ${odd} out of line` : ''}.`}>
          <LineChart data={g.data} margin={{ top: 4, right: 14, bottom: 0, left: 0 }} accessibilityLayer={false}
            onClick={s => { const i = Number(s?.activeTooltipIndex); if (s?.activeTooltipIndex != null && g.data[i]) onPick(g.data[i].id); }} className="cursor-pointer">
            <CartesianGrid vertical={false} />
            <XAxis dataKey="x" type="number" scale="log" domain={g.xd} ticks={g.xt} allowDataOverflow tickLine={false} axisLine={false} tickMargin={4} height={22} fontSize={10}
              tickFormatter={(v: number, i: number) => (i === g.xt.length - 1 ? `${v} ${xUnit}` : String(v))} />
            <YAxis dataKey="y" type="number" scale="log" domain={g.yd} ticks={g.yt} allowDataOverflow tickLine={false} axisLine={false} tickMargin={4} width={38} fontSize={10} tickFormatter={(v: number) => String(v)} />
            <ChartTooltip cursor={{ strokeDasharray: '3 3' }} isAnimationActive={false}
              content={({ active, payload }) => {
                const p = active ? (payload?.[0]?.payload as CurvePoint | undefined) : undefined;
                if (!p) return null;
                return (
                  <div className="num rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-pop">
                    <span className="font-medium text-foreground">{p.label}</span><span className="text-muted-foreground"> · {fmtCarat(p.y)} ct{p.odd ? ' · off the line' : ''}</span>
                  </div>
                );
              }} />
            <Line dataKey="y" type="linear" stroke="var(--color-y)" strokeOpacity={0.35} strokeWidth={1.25} isAnimationActive={false}
              dot={({ cx, cy, payload, index }: { cx?: number; cy?: number; payload?: CurvePoint; index?: number }) => (
                <circle key={index} cx={cx} cy={cy} r={payload?.odd ? 3.5 : 2.25} fill={payload?.odd ? 'var(--warn)' : 'var(--foreground)'} stroke="var(--card)" strokeWidth={1} />
              )}
              activeDot={{ r: 4.5, fill: 'var(--card)', stroke: 'var(--foreground)', strokeWidth: 1.5 }} />
            {marked && <ReferenceLine x={marked.x} stroke="var(--info)" strokeDasharray="3 3" />}
            {marked && <ReferenceDot x={marked.x} y={marked.y} r={4.5} fill="var(--card)" stroke="var(--info)" strokeWidth={2} />}
          </LineChart>
        </ChartContainer>
      ) : <div className="flex h-[136px] items-center justify-center text-xs text-muted-foreground">Add a few sizes to see the curve.</div>}
    </Card>
  );
}
