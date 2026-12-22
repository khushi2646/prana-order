'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Gem } from 'lucide-react';
import { api, keys, useGauge } from '@/lib/client';
import { canonSize, fmtCt, fmtINR, fmtNum, lookupGaugeBySize, type Product, type StoneLine } from '@/lib/domain';
import { Badge, Button, Card, Drawer, Field, Input, Kbd, SectionTitle, Textarea, toast } from '@/components/ui';
import { ProductSizeInput, StoneLinesEditor, cleanStoneLines } from '@/components/domain';
import { GOLD_KEYS, lineTotals, type ProductEditor, type Slot } from './editor';

const sameLines = (a: StoneLine[], b: StoneLine[]) => JSON.stringify(cleanStoneLines(a)) === JSON.stringify(cleanStoneLines(b));

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-sunken px-3 py-2">
      <p className="eyebrow">{label}</p>
      <p className="num mt-0.5 text-md font-semibold text-ink">{value}</p>
    </div>
  );
}

/**
 * Stone lines of the base product or of one version, edited in place.
 * Nothing is sent until Save; the bar with Save / Discard only shows while there are unsaved changes.
 */
export function StoneLinesCard({ slot, editor, onDirty }: { slot: Slot; editor: ProductEditor; onDirty: (dirty: boolean) => void }) {
  // Old records can hold sizes like "1.5" or "3X5": always show (and compare) the canonical form.
  const stored = useMemo(() => slot.stoneLines.map(l => (l.size ? { ...l, size: canonSize(l.shape, l.size) } : l)), [slot.stoneLines]);
  const { data: gauge } = useGauge();
  const [draft, setDraft] = useState<StoneLine[] | null>(null);
  const [saving, setSaving] = useState(false);
  const lines = draft ?? stored;
  const dirty = useMemo(() => draft != null && !sameLines(draft, stored), [draft, stored]);

  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);

  const totals = useMemo(() => lineTotals(lines), [lines]);
  const cost = useMemo(() => lines.reduce((sum, l) => {
    const hit = lookupGaugeBySize(gauge, l.shape, l.size);
    return sum + (hit?.avgRatePerCt != null ? (l.totalWeight ?? 0) * hit.avgRatePerCt : 0);
  }, 0), [lines, gauge]);

  const save = async () => {
    if (!draft || saving) return;
    const clean = cleanStoneLines(draft);
    setSaving(true);
    try {
      await (slot.number === 1 ? editor.update({ stoneLines: clean }) : editor.updateVersion(slot.number, { stoneLines: clean }));
      setDraft(null);
      toast.success('Stone lines saved');
    } catch { /* the editor has already explained and rolled back; the draft stays so nothing typed is lost */ }
    finally { setSaving(false); }
  };
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  useEffect(() => {
    if (!dirty) return;
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void saveRef.current(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dirty]);

  return (
    <Card>
      <SectionTitle count={cleanStoneLines(lines).length} action={<Badge tone={slot.number === 1 ? 'neutral' : 'brand'}>{slot.number === 1 ? 'V1 · base product' : slot.label}</Badge>}>Stone lines</SectionTitle>

      {lines.length > 0 && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Total label="Diamond weight" value={totals.dP || totals.dW ? fmtCt(totals.dW) : '—'} />
          <Total label="Diamond pieces" value={totals.dP ? fmtNum(totals.dP) : '—'} />
          <Total label="Colour-stone weight" value={totals.cP || totals.cW ? fmtCt(totals.cW) : '—'} />
          <Total label="Colour-stone pieces" value={totals.cP ? fmtNum(totals.cP) : '—'} />
          <Total label="Estimated stone cost" value={cost > 0 ? fmtINR(cost) : '—'} />
        </div>
      )}

      {lines.length === 0 && (
        <div className="mb-2 flex items-center gap-3 rounded-lg border border-dashed border-line-strong px-4 py-5 text-sm text-ink-3">
          <Gem className="h-5 w-5 shrink-0" strokeWidth={1.5} />
          No stone lines yet. Add the first one below; the weight fills in from the gauge as soon as shape, size and pieces are known.
        </div>
      )}

      <StoneLinesEditor value={lines} onChange={setDraft} />

      {dirty && (
        <div className="sticky bottom-3 z-10 mt-3 flex animate-rise-in flex-wrap items-center justify-between gap-2 rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 shadow-lift">
          <p className="text-sm font-medium text-warn">Unsaved changes to the stone lines</p>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" disabled={saving} onClick={() => setDraft(null)}>Discard</Button>
            <Button size="sm" variant="primary" loading={saving} onClick={() => void save()}>Save stone lines<Kbd className="ml-1 hidden border-white/30 bg-transparent text-brand-on sm:inline-flex">⌘S</Kbd></Button>
          </div>
        </div>
      )}
    </Card>
  );
}

// ── Add version ───────────────────────────────────────────────────────────────

interface Draft { name: string; size: string; gold: Record<string, string>; rhodiumInstruction: string; remarks: string; stoneLines: StoneLine[] }
const draftFrom = (s: Slot): Draft => ({
  name: '', size: s.size ?? '', rhodiumInstruction: s.rhodiumInstruction ?? '', remarks: s.remarks ?? '',
  gold: Object.fromEntries(GOLD_KEYS.map(([k]) => [k, s.goldWeights?.[k] != null ? String(s.goldWeights[k]) : ''])),
  stoneLines: (s.stoneLines ?? []).map(l => ({ ...l, _id: undefined })),
});

/** New version, pre-filled from the version that is open so only the differences need typing. */
export function AddVersionDrawer({ product, from, editor, onClose, onCreated }: { product: Product; from: Slot; editor: ProductEditor; onClose: () => void; onCreated: (versionNumber: number) => void }) {
  const [d, setD] = useState<Draft>(() => draftFrom(from));
  const [busy, setBusy] = useState(false);
  const nextNumber = Math.max(1, ...product.versions.map(v => v.versionNumber)) + 1;

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const goldWeights = Object.fromEntries(GOLD_KEYS.map(([k]) => [k, parseFloat(d.gold[k])] as const).filter(([, v]) => Number.isFinite(v)));
    const body = {
      name: d.name.trim() || null, size: d.size.trim() || null, goldWeights,
      rhodiumInstruction: d.rhodiumInstruction.trim() || undefined, remarks: d.remarks.trim() || undefined,
      stoneLines: cleanStoneLines(d.stoneLines).map(({ _id, ...l }) => { void _id; return l; }),
    };
    try {
      const updated = await editor.run(() => api<Product>(`${keys.product(product._id)}/versions`, { method: 'POST', body }));
      const n = Math.max(...updated.versions.map(v => v.versionNumber));
      toast.success(`Version ${n} added`);
      onCreated(n);
    } catch { /* toast already shown */ } finally { setBusy(false); }
  };

  return (
    <Drawer open onClose={onClose} width="xl" title={`Add version ${nextNumber}`}
      subtitle={`Copied from ${from.label}. Change what is different and save.`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={() => void submit()}>Create version<Kbd className="ml-1 hidden border-white/30 bg-transparent text-brand-on sm:inline-flex">⌘↵</Kbd></Button></>}>
      {/* Not a <form>: Enter inside the stone-line boxes must not create the version by accident. */}
      <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-4" onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); void submit(); } }}>
        <Field label="Version name" className="sm:col-span-2" hint={`Leave blank to call it V${nextNumber}.`}>
          <Input autoFocus value={d.name} placeholder="e.g. 2.7 aana bangle" onChange={e => setD({ ...d, name: e.target.value })} />
        </Field>
        <Field label="Size" className="sm:col-span-2">
          <ProductSizeInput category={product.category} style={product.style} value={d.size} onChange={v => setD({ ...d, size: v })} />
        </Field>
        {GOLD_KEYS.map(([k, label]) => (
          <Field key={k} label={`Gold ${label}`}>
            <Input type="number" min={0} step={0.001} inputMode="decimal" suffix="g" placeholder="—" value={d.gold[k]} onChange={e => setD({ ...d, gold: { ...d.gold, [k]: e.target.value } })} />
          </Field>
        ))}
        <Field label="Rhodium instruction" className="sm:col-span-4">
          <Input value={d.rhodiumInstruction} placeholder="e.g. Full rhodium, no rhodium, partial" onChange={e => setD({ ...d, rhodiumInstruction: e.target.value })} />
        </Field>
        <Field label="Remarks" className="sm:col-span-4">
          <Textarea rows={2} value={d.remarks} placeholder="Notes about this version" onChange={e => setD({ ...d, remarks: e.target.value })} />
        </Field>
      </div>
      <div className="mt-5" onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); void submit(); } }}>
        <SectionTitle count={cleanStoneLines(d.stoneLines).length}>Stone lines</SectionTitle>
        <StoneLinesEditor value={d.stoneLines} onChange={stoneLines => setD({ ...d, stoneLines })} />
      </div>
    </Drawer>
  );
}
