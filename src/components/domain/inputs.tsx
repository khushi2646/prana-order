'use client';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ImagePlus, Link2, Loader2, Trash2, Upload } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, keys, mutate, uploadImage, useCustomShapes, useLedger } from '@/lib/client';
import { BASE_COLOURS, BASE_SHAPES, sizeOptions } from '@/lib/catalog';
import { canonSize } from '@/lib/domain';
import { Combobox, Input, Select, toast } from '@/components/kit';
import { Thumb } from './Thumb';

type CtlSize = 'sm' | 'md' | 'lg';

/** Diamond shape with type-ahead. Typing a new shape offers to add it to the shared list. */
export function ShapeInput({ value, onChange, size = 'md', placeholder = 'Shape', className, autoFocus }: { value: string; onChange: (v: string) => void; size?: CtlSize; placeholder?: string; className?: string; autoFocus?: boolean }) {
  const { shapes } = useCustomShapes();
  const { data: ledger } = useLedger();
  const options = useMemo(() => [...new Set([...BASE_SHAPES, ...shapes, ...(ledger?.shapes ?? [])].map(s => s.toUpperCase()))].sort(), [shapes, ledger]);
  const create = useCallback(async (shape: string) => {
    try { await api('/api/settings/shapes', { method: 'POST', body: { shape } }); void mutate(keys.shapes); } catch (e) { toast.error(e); }
  }, []);
  return <Combobox value={value} onChange={onChange} options={options} size={size} placeholder={placeholder} className={className} autoFocus={autoFocus} transform={v => v.toUpperCase()} onCreate={create} />;
}

export function ColourInput({ value, onChange, size = 'md', className }: { value: string; onChange: (v: string) => void; size?: CtlSize; className?: string }) {
  const { data: ledger } = useLedger();
  const options = useMemo(() => [...new Set([...BASE_COLOURS, ...(ledger?.colours ?? [])].map(s => s.toUpperCase()))], [ledger]);
  return <Combobox value={value} onChange={onChange} options={options} size={size} placeholder="WHITE" className={className} transform={v => v.toUpperCase()} />;
}

/**
 * Stone size box. Accepts "1.2", "3x5", "5 X 3" and tidies it to the canonical stored form on blur
 * (two decimals, longer side first except round): "1.20", "5.00X3.00".
 * `suggestions` (optional) are known sizes for the current shape, offered as type-ahead.
 */
export function StoneSizeInput({ shape, value, onChange, size = 'md', className, placeholder, suggestions, invalid }:
  { shape?: string; value: string; onChange: (v: string) => void; size?: CtlSize; className?: string; placeholder?: string; suggestions?: string[]; invalid?: boolean }) {
  const ph = placeholder ?? ((shape || '').toUpperCase() === 'ROUND' ? '1.20' : '5.00X3.00');
  if (suggestions?.length) {
    return <Combobox value={value} onChange={v => onChange(v)} onPick={o => onChange(canonSize(shape, o.value))} options={suggestions} size={size} className={className} placeholder={ph} invalid={invalid} inputMode="decimal"
      transform={v => v.toUpperCase()} onCommit={v => { const c = canonSize(shape, v); if (c !== v) onChange(c); }} />;
  }
  return <Input value={value} size={size} className={cn('num', className)} placeholder={ph} invalid={invalid} inputMode="decimal"
    onChange={e => onChange(e.target.value.toUpperCase())} onBlur={e => { const c = canonSize(shape, e.target.value); if (c !== e.target.value) onChange(c); }} />;
}

/** Product size: the right list for the category + style (ring sizes, aana, bracelet inches, necklace lengths) or free text. */
export function ProductSizeInput({ category, style, value, onChange, size = 'md', className }: { category?: string | null; style?: string | null; value: string; onChange: (v: string) => void; size?: CtlSize; className?: string }) {
  const opts = sizeOptions(category, style);
  if (!opts) return <Input size={size} className={className} value={value} placeholder="e.g. 50mm" onChange={e => onChange(e.target.value)} />;
  const list = value && !opts.includes(value) ? [value, ...opts] : opts;
  return <Select size={size} className={className} value={value} onChange={e => onChange(e.target.value)} placeholder="Select size…" options={list} />;
}

/** Image by link (Google Drive share link or any image URL) or by upload / drag-and-drop / paste. */
export function ImageField({ value, onChange, allowUpload = true, hint, className, aspect = 'aspect-[4/3]' }:
  { value: string; onChange: (url: string) => void; allowUpload?: boolean; hint?: string; className?: string; aspect?: string }) {
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const send = async (file?: File | null) => {
    if (!file || !file.type.startsWith('image/')) return;
    setBusy(true);
    try { onChange(await uploadImage(file)); } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  return (
    <div className={className}>
      <div onDragOver={e => { if (allowUpload) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
        onDrop={e => { if (!allowUpload) return; e.preventDefault(); setOver(false); void send(e.dataTransfer.files?.[0]); }}
        onPaste={e => { const f = [...e.clipboardData.files][0]; if (allowUpload && f) { e.preventDefault(); void send(f); } }}
        className={cn('relative overflow-hidden rounded-lg border bg-sunken transition-colors', aspect, over ? 'border-brand bg-brand-soft' : value ? 'border-line' : 'border-dashed border-line-strong')}>
        {value ? <Thumb src={value} size={900} className="h-full w-full" />
          : (
            <button type="button" disabled={!allowUpload} onClick={() => fileRef.current?.click()} className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-ink-3 hover:text-ink-2">
              <ImagePlus className="h-6 w-6" strokeWidth={1.5} />
              <span className="text-sm">{allowUpload ? 'Drop, paste or click to upload' : 'Paste a link below'}</span>
            </button>
          )}
        {busy && <div className="absolute inset-0 flex items-center justify-center bg-surface/70"><Loader2 className="h-5 w-5 animate-spin text-brand" /></div>}
        {value && !busy && (
          <div className="absolute right-2 top-2 flex gap-1">
            {allowUpload && <button type="button" title="Replace image" onClick={() => fileRef.current?.click()} className="flex h-7 w-7 items-center justify-center rounded-md bg-surface/90 text-ink-2 shadow-card hover:text-ink"><Upload className="h-3.5 w-3.5" /></button>}
            <button type="button" title="Remove image" onClick={() => onChange('')} className="flex h-7 w-7 items-center justify-center rounded-md bg-surface/90 text-danger shadow-card"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        )}
      </div>
      <Input className="mt-2" size="sm" prefix={<Link2 />} value={value} placeholder="Paste a Google Drive or image link" onChange={e => onChange(e.target.value.trim())} />
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { void send(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
