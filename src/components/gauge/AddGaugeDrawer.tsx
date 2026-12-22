'use client';
import { useMemo, useState } from 'react';
import { api, getPref, keys, mutate, setPref } from '@/lib/client';
import { formatSize, lookupGauge, type GaugeEntry } from '@/lib/domain';
import { ShapeInput } from '@/components/domain';
import { Button, Drawer, Field, Input, Segmented, toast } from '@/components/ui';
import { entryKey, fmtCarat, fmtMoney, keyOf, stonePrice, up } from './lib';

export interface GaugeDraft { type: 'ROUND' | 'FANCY'; shape: string; L: string; W: string; caratPerStone: string; avgRatePerCt: string }
export const emptyDraft = (over: Partial<GaugeDraft> = {}): GaugeDraft => ({ type: 'ROUND', shape: '', L: '', W: '', caratPerStone: '', avgRatePerCt: '', ...over });

const pos = (s: string) => { const n = Number(s.trim()); return s.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null; };

/** Add one gauge entry. Mounted only while open, so it always starts from `initial`. */
export function AddGaugeDrawer({ initial, entries, onClose, onCreated }:
  { initial: GaugeDraft; entries: GaugeEntry[]; onClose: () => void; onCreated: (e: GaugeEntry) => void }) {
  const [f, setF] = useState<GaugeDraft>(initial);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<GaugeDraft>) => setF(p => ({ ...p, ...patch }));

  const round = f.type === 'ROUND';
  const shape = round ? 'ROUND' : up(f.shape);
  const l = pos(f.L), w = round ? null : pos(f.W);
  const L = l != null && w != null ? Math.max(l, w) : l, W = l != null && w != null ? Math.min(l, w) : null;
  const size = L != null ? formatSize(shape, L, W) : undefined;
  const carat = pos(f.caratPerStone);
  const rateText = f.avgRatePerCt.trim();
  const rate = rateText === '' ? null : Number(rateText);
  const rateBad = rate != null && (!Number.isFinite(rate) || rate < 0);

  const duplicate = useMemo(() => (shape && size ? entries.find(e => keyOf(e) === entryKey(shape, size)) : undefined), [entries, shape, size]);
  const nearest = useMemo(() => (shape && L != null && !duplicate ? lookupGauge(entries, shape, L, W) : null), [entries, shape, L, W, duplicate]);

  const errors = {
    shape: !shape ? 'Choose a shape' : '',
    L: l == null ? 'Enter the length in mm' : '',
    W: !round && f.W.trim() !== '' && w == null ? 'Enter a number above zero' : '',
    carat: carat == null ? 'Enter the weight of one stone' : '',
    rate: rateBad ? 'Enter a number' : '',
  };
  const ok = !Object.values(errors).some(Boolean) && !duplicate;

  const save = async (another: boolean) => {
    setTried(true);
    if (!ok || saving) return;
    setSaving(true);
    try {
      const created = await api<GaugeEntry>(keys.gauge, { method: 'POST', body: { type: f.type, shape, L, W, caratPerStone: carat, avgRatePerCt: rate } });
      await mutate<GaugeEntry[]>(keys.gauge, list => [...(list ?? []), created], { revalidate: false });
      setPref('gauge.add', { type: f.type, shape });
      onCreated(created);
      if (another) { setF(emptyDraft({ type: f.type, shape: f.shape, avgRatePerCt: f.avgRatePerCt })); setTried(false); document.getElementById('gauge-add-l')?.focus(); }
      else onClose();
    } catch (e) { toast.error(e); } finally { setSaving(false); }
  };

  return (
    <Drawer open onClose={onClose} width="sm" title="Add gauge entry" subtitle="The weight of one stone of a given shape and size" onSubmit={() => void save(false)}
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button onClick={() => void save(true)} disabled={saving}>Save and add another</Button>
        <Button type="submit" variant="primary" loading={saving}>Save</Button>
      </>}>
      <div className="space-y-4">
        <div>
          <span className="label">Type</span>
          <Segmented value={f.type} onChange={type => set({ type })} options={[{ value: 'ROUND', label: 'Round' }, { value: 'FANCY', label: 'Fancy shape' }]} />
        </div>

        {!round && (
          <Field label="Shape" required error={tried && errors.shape}>
            <ShapeInput value={f.shape} autoFocus={!f.shape} placeholder="PEAR, OVAL, MARQUISE…" onChange={v => (up(v) === 'ROUND' ? set({ type: 'ROUND', shape: '' }) : set({ shape: v }))} />
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label={round ? 'Diameter' : 'Length'} required error={tried && errors.L} className={round ? 'col-span-2' : undefined}>
            <Input id="gauge-add-l" className="num" inputMode="decimal" suffix="mm" autoFocus={round || !!f.shape} value={f.L} onChange={e => set({ L: e.target.value })} placeholder={round ? '1.20' : '5.00'} invalid={tried && !!errors.L} />
          </Field>
          {!round && (
            <Field label="Width" error={errors.W} hint="Leave empty for one-sided sizes">
              <Input className="num" inputMode="decimal" suffix="mm" value={f.W} onChange={e => set({ W: e.target.value })} placeholder="3.00" invalid={!!errors.W} />
            </Field>
          )}
        </div>

        {size && shape && (
          duplicate
            ? <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger"><span className="num font-semibold">{shape} {size}</span> is already in the gauge at {fmtCarat(duplicate.caratPerStone)} ct per stone. Change it in the table instead.</p>
            : <p className="rounded-md bg-sunken px-3 py-2 text-sm text-ink-2">Will be saved as <span className="num font-semibold text-ink">{shape} {size}</span>{l != null && w != null && w > l ? ' (longer side first)' : ''}.
                {nearest && <span className="text-ink-3"> Nearest size in the gauge: <span className="num">{nearest.matchedSizeStr}</span> at {fmtCarat(nearest.caratPerStone)} ct.</span>}</p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Carat per stone" required error={tried && errors.carat}>
            <Input className="num" inputMode="decimal" suffix="ct" value={f.caratPerStone} onChange={e => set({ caratPerStone: e.target.value })} placeholder={nearest ? fmtCarat(nearest.caratPerStone) : '0.010'} invalid={tried && !!errors.carat} />
          </Field>
          <Field label="Average rate per carat" error={errors.rate}
            action={nearest?.avgRatePerCt != null && rateText === '' ? <button type="button" className="text-xs font-medium text-brand hover:underline" onClick={() => set({ avgRatePerCt: String(Math.round(nearest.avgRatePerCt!)) })}>Use ₹{Math.round(nearest.avgRatePerCt).toLocaleString('en-IN')}</button> : undefined}>
            <Input className="num" inputMode="decimal" prefix={<span className="text-sm">₹</span>} value={f.avgRatePerCt} onChange={e => set({ avgRatePerCt: e.target.value })} placeholder="Optional" invalid={!!errors.rate} />
          </Field>
        </div>

        {carat != null && rate != null && !rateBad && <p className="text-sm text-ink-3">About <span className="num font-medium text-ink">{fmtMoney(stonePrice(carat, rate))}</span> per stone.</p>}
      </div>
    </Drawer>
  );
}

/** Last-used type and shape, so adding a run of sizes for one shape needs no re-typing. */
export const lastDraft = (): GaugeDraft => emptyDraft(getPref<Partial<GaugeDraft>>('gauge.add', {}));
