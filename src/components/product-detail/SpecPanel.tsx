'use client';
import { useRef, useState, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, keys, useGauge } from '@/lib/client';
import { getSizeType, sizeOptions } from '@/lib/catalog';
import { fmtCt, fmtDate, fmtINR, fmtNum, plural, type GoldWeights, type Product, type StoneLine } from '@/lib/domain';
import { Button, Card, Drawer, Field, Input, Kbd, SectionTitle, Textarea, toast } from '@/components/kit';
import { ProductSizeInput, StoneLinesEditor, cleanStoneLines } from '@/components/domain';
import { GOLD_KEYS, diamondCost, lineTotals, slotDiff, useSavedTick, type ProductEditor, type Slot, type VersionPatch } from './editor';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Editable, QUIET, Row, SavedTick } from './fields';

/** The unit follows the shared size rule: loose bracelets (tennis, chain…) are in inches, stiff ones in aana. */
const SIZE_LABEL = { ring: 'Ring size', bangle: 'Size, aana', 'bracelet-inch': 'Size, inches', necklace: 'Length, inches', free: 'Size' } as const;
const gText = (v?: number | null) => (v != null ? `${+v.toFixed(3)} g` : '');

function Cell({ label, sub, subTone, className, children }: { label: ReactNode; sub?: ReactNode; subTone?: 'warn'; className?: string; children: ReactNode }) {
  return (
    <div className={cn('-mb-px -mr-px min-w-0 border-b border-r border-line px-4 pb-2 pt-2.5', className)}>
      <p className="truncate text-xs font-medium text-ink-3">{label}</p>
      {children}
      {sub != null && sub !== '' && <p className={cn('truncate text-2xs', subTone === 'warn' ? 'font-medium text-warn' : 'text-ink-3')}>{sub}</p>}
    </div>
  );
}
const Read = ({ children, empty }: { children: ReactNode; empty?: boolean }) => (
  <p className={cn('num flex h-8 items-center gap-1.5 truncate text-[17px] font-semibold leading-6', empty ? 'text-ink-3' : 'text-ink')}>{children}</p>
);

/** Size: a list choice saves at once (ring sizes, aana, bracelet inches by style, necklace lengths); free text saves on Enter or when the box is left. */
function SizeValue({ product, value, onSave }: { product: Product; value: string; onSave: (v: string) => Promise<unknown> }) {
  const [saved, track] = useSavedTick();
  if (!sizeOptions(product.category, product.style)) return <Editable big label="Size" value={value} placeholder="Add size" onSave={onSave} />;
  return (
    <div className={cn('relative -mx-2', QUIET)}>
      <ProductSizeInput category={product.category} style={product.style} value={value} onChange={v => { if (v !== value) track(onSave(v)).catch(() => {}); }}
        className="[&_:is([data-slot=input],[data-slot=native-select])]:h-8! [&_:is([data-slot=input],[data-slot=native-select])]:pl-2! [&_:is([data-slot=input],[data-slot=native-select])]:text-[17px]! [&_:is([data-slot=input],[data-slot=native-select])]:font-semibold" />
      <SavedTick show={saved} className="right-7" />
    </div>
  );
}

/**
 * One version of the design at a glance: tabs for V1 and every saved version (each says what it changes),
 * then size, gold weight by carat, stone totals and the estimated diamond cost. Size, gold, rhodium and remarks are edited in place.
 */
export function SpecPanel({ product, slots, slot, lines, dirty, editor, onSelect, onAdd, onDelete }:
  { product: Product; slots: Slot[]; slot: Slot; lines: StoneLine[]; dirty: boolean; editor: ProductEditor; onSelect: (n: number) => void; onAdd: () => void; onDelete: () => void }) {
  const { data: gauge } = useGauge();
  const base = slots[0];
  const isBase = slot.number === 1;
  const save = (patch: VersionPatch) => (isBase ? editor.update(patch) : editor.updateVersion(slot.number, patch));
  const saveGold = (key: keyof GoldWeights, raw: string) => {
    const next: GoldWeights = {};
    for (const [k] of GOLD_KEYS) { const v = k === key ? (raw === '' ? null : parseFloat(raw)) : slot.goldWeights?.[k]; if (v != null && Number.isFinite(v)) next[k] = v; }
    return save({ goldWeights: next });
  };
  const t = lineTotals(lines);
  const c = diamondCost(lines, gauge);
  const was = (now: string, then: string) => (!isBase && now !== then ? `V1: ${then || 'not set'}` : undefined);
  const unsaved = dirty ? ' · not saved yet' : '';

  return (
    <Card pad={false}>
      <div className="flex items-stretch border-b border-line">
        <Tabs value={String(slot.number)} onValueChange={v => onSelect(Number(v))} className="min-w-0 flex-1 gap-0">
          <TabsList variant="line" aria-label="Versions" className="h-[52px]! w-full justify-start gap-1 overflow-x-auto overflow-y-hidden px-2 py-0">
            {slots.map(s => {
              const on = s.number === slot.number;
              const diff = s.number === 1 ? [] : slotDiff(base, s);
              return (
                <TabsTrigger key={s.number} value={String(s.number)} className="h-[52px] max-w-[220px] flex-none flex-col items-start justify-center gap-0 rounded-none px-2 text-left after:bottom-0!">
                  <span className={cn('flex max-w-full items-baseline gap-1.5 text-sm font-semibold', on ? 'text-ink' : 'text-ink-2')}>
                    <span className="truncate">{s.number === 1 ? 'V1' : s.label}</span>
                    {s.number !== 1 && s.name && <span className="shrink-0 text-2xs font-medium text-ink-3">V{s.number}</span>}
                  </span>
                  <span className="max-w-full truncate text-2xs font-normal text-ink-3">{s.number === 1 ? 'Base product' : diff.length ? `Changes ${diff.join(', ')}` : 'Same as V1'}</span>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>
        <div className="flex shrink-0 items-center border-l border-line px-3">
          <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={onAdd} title="Copy this version's details into a new version">Add version</Button>
        </div>
      </div>

      {!isBase && (
        <div className="flex items-center gap-3 border-b border-line py-1 pl-4 pr-2">
          <span className="shrink-0 text-xs font-medium text-ink-3">Version {slot.number}</span>
          <Editable label="Version name" className="min-w-0 flex-1" value={slot.name ?? ''} placeholder="Name this version, e.g. 2.7 aana bangle" onSave={v => save({ name: v || null })} />
          {slot.createdAt && <span className="hidden shrink-0 text-xs text-ink-3 sm:block">Added {fmtDate(slot.createdAt)}</span>}
          <Button size="sm" variant="danger-ghost" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={onDelete}>Delete version</Button>
        </div>
      )}

      <div className="grid grid-cols-3 overflow-hidden sm:grid-cols-6">
        <Cell label={SIZE_LABEL[getSizeType(product.category, product.style)]} className="col-span-3" sub={was(slot.size ?? '', base.size ?? '')}>
          <SizeValue product={product} value={slot.size ?? ''} onSave={v => save({ size: v || null })} />
        </Cell>
        {GOLD_KEYS.map(([key, label]) => (
          <Cell key={key} label={`Gold ${label}`} sub={was(gText(slot.goldWeights?.[key]), gText(base.goldWeights?.[key]))}>
            <Editable big type="number" step={0.001} label={`Gold ${label} in grams`} value={slot.goldWeights?.[key] != null ? String(slot.goldWeights[key]) : ''} display={gText(slot.goldWeights?.[key])} onSave={v => saveGold(key, v)} />
          </Cell>
        ))}
        <Cell label="Diamonds" className="sm:col-span-2" sub={t.dP || t.dW ? `${fmtNum(t.dP)} pcs${unsaved}` : undefined} subTone={dirty ? 'warn' : undefined}>
          <Read empty={!t.dW}>{t.dW > 0 ? fmtCt(t.dW) : '—'}</Read>
        </Cell>
        <Cell label="Colour stones" className="sm:col-span-2" sub={t.cP || t.cW ? `${fmtNum(t.cP)} pcs${unsaved}` : undefined} subTone={dirty ? 'warn' : undefined}>
          <Read empty={!t.cW}>{t.cW > 0 ? fmtCt(t.cW) : '—'}</Read>
        </Cell>
        <Cell label="Diamond cost" className="sm:col-span-2"
          sub={c.cost > 0 ? (c.unpriced ? `estimate · ${plural(c.unpriced, 'line')} without a rate or weight` : 'estimate at gauge rates') : c.diamonds ? 'needs weights and gauge rates' : undefined}>
          <Read empty={c.cost <= 0}>{c.cost > 0 ? fmtINR(c.cost) : '—'}</Read>
        </Cell>
      </div>

      <div className="py-1.5">
        <Row label="Rhodium"><Editable label="Rhodium instruction" value={slot.rhodiumInstruction ?? ''} placeholder="Add instruction, e.g. full rhodium" onSave={v => save({ rhodiumInstruction: v || null })} /></Row>
        <Row label="Remarks" top><Editable multiline label="Remarks" value={slot.remarks ?? ''} placeholder={isBase ? 'Add notes about this design' : 'Add notes about this version'} onSave={v => save({ remarks: v || null })} /></Row>
      </div>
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
  const busyRef = useRef(false);
  const nextNumber = Math.max(1, ...product.versions.map(v => v.versionNumber)) + 1;

  const submit = async () => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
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
    } catch { /* toast already shown */ } finally { busyRef.current = false; setBusy(false); }
  };

  return (
    <Drawer open onClose={onClose} width="xl" title={`Add version ${nextNumber}`}
      subtitle={`Copied from ${from.number === 1 ? 'V1' : from.label}. Change what is different and save.`}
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
