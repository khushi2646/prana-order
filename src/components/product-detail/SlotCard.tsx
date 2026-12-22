'use client';
import { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { sizeOptions } from '@/lib/catalog';
import { fmtDate, type GoldWeights, type Product } from '@/lib/domain';
import { Button, Card } from '@/components/ui';
import { ProductSizeInput } from '@/components/domain';
import { GOLD_KEYS, slotSummary, useSavedTick, type ProductEditor, type Slot, type VersionPatch } from './editor';
import { FieldBox, TextField } from './fields';

/** V1 (the base product) and each saved version as tabs, with each one's totals underneath so they compare at a glance. */
export function VersionBar({ slots, active, onSelect, onAdd }: { slots: Slot[]; active: number; onSelect: (n: number) => void; onAdd: () => void }) {
  return (
    <div role="tablist" aria-label="Versions" className="flex items-stretch gap-1.5 overflow-x-auto pb-0.5">
      {slots.map(s => {
        const on = s.number === active;
        return (
          <button key={s.number} role="tab" type="button" aria-selected={on} onClick={() => onSelect(s.number)}
            className={cn('flex min-w-[132px] max-w-[260px] shrink-0 flex-col rounded-lg border px-3 py-1.5 text-left transition-colors',
              on ? 'border-brand bg-brand-soft' : 'border-line bg-surface hover:border-line-strong hover:bg-sunken/60')}>
            <span className={cn('flex items-center gap-1.5 truncate text-sm font-semibold', on ? 'text-brand' : 'text-ink')}>
              {s.label}
              {s.number === 1 ? <span className="text-2xs font-medium text-ink-3">Base</span> : s.name ? <span className="text-2xs font-medium text-ink-3">V{s.number}</span> : null}
            </span>
            <span className="num truncate text-2xs text-ink-3">{slotSummary(s)}</span>
          </button>
        );
      })}
      <button type="button" onClick={onAdd} title="Copy this version's details into a new version"
        className="flex shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-line-strong px-3 text-sm font-medium text-ink-2 transition-colors hover:border-brand hover:text-brand">
        <Plus className="h-4 w-4" />Add version
      </button>
    </div>
  );
}

/** Size box that saves itself: a list choice saves at once, free text saves on Enter or when the box is left. */
function SizeField({ product, value, onSave }: { product: Product; value: string; onSave: (v: string) => Promise<unknown> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const [saved, track] = useSavedTick();
  const isList = !!sizeOptions(product.category, product.style);
  const commit = (v: string | null) => {
    draftRef.current = null; setDraft(null);
    if (v != null && v.trim() !== value.trim()) track(onSave(v.trim())).catch(() => {});
  };
  return (
    <FieldBox label="Size" saved={saved}>
      <div onBlur={() => commit(draftRef.current)} onKeyDown={e => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.target.blur(); else if (e.key === 'Escape') { draftRef.current = null; setDraft(null); } }}>
        <ProductSizeInput category={product.category} style={product.style} value={draft ?? value}
          onChange={v => { if (isList) commit(v); else { draftRef.current = v; setDraft(v); } }} />
      </div>
    </FieldBox>
  );
}

/** The details that can differ between versions: size, gold weights, rhodium and remarks (plus the version's own name). */
export function SlotCard({ product, slot, editor, onDelete }: { product: Product; slot: Slot; editor: ProductEditor; onDelete: () => void }) {
  const isBase = slot.number === 1;
  const save = (patch: VersionPatch) => (isBase ? editor.update(patch) : editor.updateVersion(slot.number, patch));
  const saveGold = (key: keyof GoldWeights, raw: string) => {
    const next: GoldWeights = {};
    for (const [k] of GOLD_KEYS) { const v = k === key ? (raw === '' ? null : parseFloat(raw)) : slot.goldWeights?.[k]; if (v != null && Number.isFinite(v)) next[k] = v; }
    return save({ goldWeights: next });
  };

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-md font-semibold text-ink">
          {isBase ? 'Size and gold' : `Version ${slot.number}`}
          <span className="ml-2 text-sm font-normal text-ink-3">{isBase ? 'V1, the base product' : slot.createdAt ? `Added ${fmtDate(slot.createdAt)}` : ''}</span>
        </h2>
        {!isBase && <Button size="sm" variant="danger-ghost" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={onDelete}>Delete version</Button>}
      </div>

      <div className="grid grid-cols-6 gap-x-4 gap-y-3.5 lg:grid-cols-5">
        {!isBase && (
          <TextField className="col-span-6 lg:col-span-5" label="Version name" value={slot.name ?? ''} placeholder={`V${slot.number} (e.g. 2.7 aana bangle)`}
            onSave={v => save({ name: v || null })} />
        )}
        <div className="col-span-6 lg:col-span-2"><SizeField product={product} value={slot.size ?? ''} onSave={v => save({ size: v || null })} /></div>
        {GOLD_KEYS.map(([key, label]) => (
          <TextField key={key} className="col-span-2 lg:col-span-1" label={`Gold ${label}`} type="number" step={0.001} suffix="g" placeholder="—"
            value={slot.goldWeights?.[key] != null ? String(slot.goldWeights[key]) : ''} onSave={v => saveGold(key, v)} />
        ))}
        <TextField className="col-span-6 lg:col-span-2" label="Rhodium instruction" value={slot.rhodiumInstruction ?? ''} placeholder="e.g. Full rhodium, no rhodium, partial"
          onSave={v => save({ rhodiumInstruction: v || null })} />
        <TextField className="col-span-6 lg:col-span-3" label="Remarks" multiline value={slot.remarks ?? ''} placeholder={isBase ? 'Notes about this design' : 'Notes about this version'}
          onSave={v => save({ remarks: v || null })} />
      </div>
    </Card>
  );
}
