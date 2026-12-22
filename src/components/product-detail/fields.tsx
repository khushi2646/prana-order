'use client';
import { useRef, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Input, Textarea, toast } from '@/components/ui';
import { useSavedTick } from './editor';

/** Subtle confirmation next to a field label once its save has landed. */
export function SavedTick({ show }: { show: boolean }) {
  return (
    <span aria-live="polite" className="inline-flex">
      {show && <span className="inline-flex animate-fade-in items-center gap-0.5 whitespace-nowrap text-2xs font-medium text-ok"><Check className="h-3 w-3" />Saved</span>}
    </span>
  );
}

/** Label row + control. Not a <label> so that chip groups and segmented controls can live inside it. */
export function FieldBox({ label, saved, action, hint, className, children }: { label: ReactNode; saved?: boolean; action?: ReactNode; hint?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="mb-1 flex h-4 items-center justify-between gap-2">
        <span className="min-w-0 truncate text-xs font-medium text-ink-2">{label}</span>
        <span className="flex shrink-0 items-center gap-2">{saved != null && <SavedTick show={saved} />}{action}</span>
      </div>
      {children}
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

/**
 * Text / number box that saves itself: Enter or leaving the box saves, Esc puts the old value back.
 * `onSave` only runs when the value really changed.
 */
export function TextField({ label, value, onSave, placeholder, type = 'text', multiline, suffix, hint, mono, className, step, action }:
  { label: ReactNode; value: string; onSave: (v: string) => Promise<unknown>; placeholder?: string; type?: 'text' | 'number'; multiline?: boolean; suffix?: ReactNode; hint?: ReactNode; mono?: boolean; className?: string; step?: number; action?: ReactNode }) {
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const [saved, track] = useSavedTick();
  const set = (v: string | null) => { draftRef.current = v; setDraft(v); };
  const commit = () => {
    const d = draftRef.current; set(null);
    if (d == null) return;
    const next = d.trim();
    if (next !== value.trim()) track(onSave(next)).catch(() => {});
  };
  const shared = {
    value: draft ?? value, placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(e.target.value),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Escape') { set(null); e.currentTarget.blur(); }
      else if (e.key === 'Enter' && (!multiline || e.metaKey || e.ctrlKey)) { e.preventDefault(); e.currentTarget.blur(); }
    },
  };
  return (
    <FieldBox label={label} saved={saved} hint={hint} className={className} action={action}>
      {multiline
        ? <Textarea rows={3} {...shared} />
        : <Input type={type} step={step} min={type === 'number' ? 0 : undefined} inputMode={type === 'number' ? 'decimal' : undefined} suffix={suffix} className={cn(mono && !suffix && 'code', type === 'number' && !suffix && 'num')} {...shared} />}
    </FieldBox>
  );
}

/** Small copy-to-clipboard button for codes. */
export function CopyButton({ text, label = 'Copy', className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" title={label} aria-label={label} className={cn('inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-ink-3 transition-colors hover:bg-sunken hover:text-ink', className)}
      onClick={async e => {
        e.preventDefault(); e.stopPropagation();
        try { await navigator.clipboard.writeText(text); setDone(true); toast.success(`Copied ${text}`); setTimeout(() => setDone(false), 1500); }
        catch { toast.error('Could not copy. Select the text and copy it by hand.'); }
      }}>
      {done ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}
