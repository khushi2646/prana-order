'use client';
import { useMemo } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { useGauge } from '@/lib/client';
import { STONE_TYPES } from '@/lib/catalog';
import { canonSize, fmtCt, fmtINR, lookupGaugeBySize, type StoneLine } from '@/lib/domain';
import { Button, IconButton, Input, Select } from '@/components/ui';
import { ColourInput, ShapeInput, StoneSizeInput } from './inputs';

const DIAMOND = new Set(['Diamond', 'Colored Diamond']);
export const EMPTY_STONE_LINE: StoneLine = { stoneType: 'Diamond', shape: '', size: '', colour: 'WHITE', count: undefined, totalWeight: undefined, setting: '', remarks: '' };

/** Diamond / colour-stone totals for a set of lines (same rule the server uses when saving). */
export function stoneTotals(lines: StoneLine[]) {
  let dW = 0, dP = 0, cW = 0, cP = 0, cost = 0;
  for (const l of lines) { if (DIAMOND.has(l.stoneType ?? '')) { dW += l.totalWeight ?? 0; dP += l.count ?? 0; } else if (l.stoneType) { cW += l.totalWeight ?? 0; cP += l.count ?? 0; } }
  return { dW: +dW.toFixed(3), dP, cW: +cW.toFixed(3), cP, cost };
}

/**
 * Editable stone lines for a catalogue product or version.
 * Weight fills itself in from the diamond gauge (pieces × carat per stone) the moment shape, size or pieces change —
 * no network call. It can still be typed over by hand. Sizes are tidied to the canonical format on blur.
 */
export function StoneLinesEditor({ value, onChange, compact }: { value: StoneLine[]; onChange: (lines: StoneLine[]) => void; compact?: boolean }) {
  const { data: gauge } = useGauge();
  const hits = useMemo(() => value.map(l => lookupGaugeBySize(gauge, l.shape, l.size)), [value, gauge]);
  const totals = useMemo(() => stoneTotals(value), [value]);
  const cost = useMemo(() => value.reduce((s, l, i) => s + (hits[i]?.avgRatePerCt != null ? (l.totalWeight ?? 0) * (hits[i]!.avgRatePerCt as number) : 0), 0), [value, hits]);

  const patch = (i: number, p: Partial<StoneLine>) => {
    onChange(value.map((l, idx) => {
      if (idx !== i) return l;
      const next = { ...l, ...p };
      if ('shape' in p || 'size' in p || 'count' in p) {
        const hit = lookupGaugeBySize(gauge, next.shape, canonSize(next.shape, next.size));
        if (hit && next.count != null) next.totalWeight = +(next.count * hit.caratPerStone).toFixed(3);
      }
      return next;
    }));
  };
  const add = () => { const last = value[value.length - 1]; onChange([...value, { ...EMPTY_STONE_LINE, stoneType: last?.stoneType || 'Diamond', shape: last?.shape || '', colour: last?.colour || 'WHITE', setting: last?.setting || '' }]); };
  const num = (v: string) => (v === '' ? undefined : Number(v));

  return (
    <div>
      {value.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[820px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="bg-sunken text-left text-2xs font-semibold uppercase tracking-[0.06em] text-ink-3">
                <th className="px-2 py-1.5">Type</th><th className="px-2 py-1.5">Shape</th><th className="px-2 py-1.5">Size (mm)</th><th className="px-2 py-1.5">Colour</th>
                <th className="px-2 py-1.5 text-right">Pieces</th><th className="px-2 py-1.5 text-right">Weight (ct)</th>
                {!compact && <><th className="px-2 py-1.5">Setting</th><th className="px-2 py-1.5">Remarks</th></>}
                <th className="w-16 px-2 py-1.5" />
              </tr>
            </thead>
            <tbody>
              {value.map((l, i) => {
                const hit = hits[i];
                return (
                  <tr key={l._id ?? i} className="align-top">
                    <td className="border-t border-line p-1"><Select size="sm" className="w-[132px]" value={l.stoneType ?? ''} onChange={e => patch(i, { stoneType: e.target.value })} options={[...STONE_TYPES]} placeholder="Type…" /></td>
                    <td className="border-t border-line p-1"><ShapeInput size="sm" className="w-[124px]" value={l.shape ?? ''} onChange={v => patch(i, { shape: v })} /></td>
                    <td className="border-t border-line p-1">
                      <StoneSizeInput size="sm" className="w-[104px]" shape={l.shape} value={l.size ?? ''} onChange={v => patch(i, { size: v })} />
                      {hit && <p className={`mt-0.5 px-1 text-2xs ${hit.isExact ? 'text-ink-3' : 'text-warn'}`}>{hit.isExact ? `${hit.caratPerStone} ct/stone` : `nearest ${hit.matchedSizeStr} · ${hit.caratPerStone} ct`}</p>}
                    </td>
                    <td className="border-t border-line p-1"><ColourInput size="sm" className="w-[104px]" value={l.colour ?? ''} onChange={v => patch(i, { colour: v })} /></td>
                    <td className="border-t border-line p-1"><Input size="sm" type="number" min={0} step={1} className="w-[68px] text-right num" placeholder="0" value={l.count ?? ''} onChange={e => patch(i, { count: num(e.target.value) })} /></td>
                    <td className="border-t border-line p-1">
                      <Input size="sm" type="number" min={0} step={0.001} className="w-[84px] text-right num" placeholder="0.000" value={l.totalWeight ?? ''} onChange={e => patch(i, { totalWeight: num(e.target.value) })} />
                      {hit?.avgRatePerCt != null && (l.totalWeight ?? 0) > 0 && <p className="mt-0.5 px-1 text-right text-2xs text-ink-3">{fmtINR((l.totalWeight ?? 0) * hit.avgRatePerCt)}</p>}
                    </td>
                    {!compact && <>
                      <td className="border-t border-line p-1"><Input size="sm" className="min-w-[90px]" placeholder="—" value={l.setting ?? ''} onChange={e => patch(i, { setting: e.target.value })} /></td>
                      <td className="border-t border-line p-1"><Input size="sm" className="min-w-[110px]" placeholder="—" value={l.remarks ?? ''} onChange={e => patch(i, { remarks: e.target.value })}
                        onKeyDown={e => { if (e.key === 'Enter' && i === value.length - 1) { e.preventDefault(); add(); } }} /></td>
                    </>}
                    <td className="border-t border-line p-1">
                      <div className="flex justify-end">
                        <IconButton label="Duplicate row" onClick={() => onChange([...value.slice(0, i + 1), { ...l, _id: undefined }, ...value.slice(i + 1)])}><Copy className="h-3.5 w-3.5" /></IconButton>
                        <IconButton label="Remove row" variant="danger-ghost" onClick={() => onChange(value.filter((_, idx) => idx !== i))}><Trash2 className="h-3.5 w-3.5" /></IconButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={add}>Add stone line</Button>
        {value.length > 0 && (
          <p className="num text-sm text-ink-2">
            {totals.dP > 0 && <span>Diamonds <b className="font-semibold text-ink">{totals.dP} pcs · {fmtCt(totals.dW)}</b></span>}
            {totals.cP > 0 && <span className="ml-4">Colour stones <b className="font-semibold text-ink">{totals.cP} pcs · {fmtCt(totals.cW)}</b></span>}
            {cost > 0 && <span className="ml-4">Est. stones <b className="font-semibold text-ink">{fmtINR(cost)}</b></span>}
          </p>
        )}
      </div>
    </div>
  );
}

/** Clean lines for saving: drop blank rows, canonical sizes, numbers as numbers. */
export function cleanStoneLines(lines: StoneLine[]): StoneLine[] {
  return lines.filter(l => l.stoneType && (l.shape || l.size || l.count != null)).map(l => ({
    ...(l._id ? { _id: l._id } : {}), stoneType: l.stoneType, shape: l.shape?.trim().toUpperCase() || undefined, size: l.size ? canonSize(l.shape, l.size) : undefined,
    colour: l.colour?.trim().toUpperCase() || 'WHITE', count: l.count ?? undefined, totalWeight: l.totalWeight ?? undefined, setting: l.setting?.trim() || undefined, remarks: l.remarks?.trim() || undefined,
  }));
}
