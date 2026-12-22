'use client';
import { useRef, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button, Card, IconButton, Input, Textarea, toast } from '@/components/kit';
import { useSavedTick } from './editor';

/** The page's panel: a flat Card with a 44px header row. Same as the home screen. (`overflow-visible` so sticky bars and the "Saved" notes inside are not clipped.) */
export function Panel({ title, note, action, children, className, id }: { title: ReactNode; note?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <Card id={id} pad={false} className={cn('scroll-mt-20 overflow-visible', className)}>
      <div className="flex h-11 items-center justify-between gap-3 border-b border-line px-4">
        <h2 className="flex min-w-0 items-baseline gap-2 text-sm font-semibold text-ink"><span className="shrink-0">{title}</span>{note != null && <span className="num truncate text-xs font-normal text-ink-3">{note}</span>}</h2>
        {action && <div className="flex shrink-0 items-center gap-1.5">{action}</div>}
      </div>
      {children}
    </Card>
  );
}

/**
 * Wrap shared controls (Select, Combobox, Input) in this to make them read as plain values:
 * no border until the pointer is over them or they have the focus. The arrow of a list stays hidden on desktop until then; phones always show it (no hover there).
 */
export const QUIET = cn(
  '[&_:is([data-slot=input],[data-slot=native-select])]:border-transparent [&_:is([data-slot=input],[data-slot=native-select])]:bg-transparent [&_:is([data-slot=input],[data-slot=native-select])]:shadow-none',
  '[&_:is([data-slot=input],[data-slot=native-select]):hover]:border-line-strong [&_:is([data-slot=input],[data-slot=native-select]):focus-visible]:border-ring [&_:is([data-slot=input],[data-slot=native-select]):focus-visible]:bg-background',
  'md:[&_.lucide-chevron-down]:opacity-0 md:[&:hover_.lucide-chevron-down]:opacity-100 md:[&:focus-within_.lucide-chevron-down]:opacity-100',
);
/** The same, on desktop only: for dense grids of boxes, which stay boxes on a phone. */
export const QUIET_MD = cn(
  'md:[&_:is([data-slot=input],[data-slot=native-select])]:border-transparent md:[&_:is([data-slot=input],[data-slot=native-select])]:bg-transparent md:[&_:is([data-slot=input],[data-slot=native-select])]:shadow-none',
  'md:[&_:is([data-slot=input],[data-slot=native-select]):hover]:border-line-strong md:[&_:is([data-slot=input],[data-slot=native-select]):focus-visible]:border-ring md:[&_:is([data-slot=input],[data-slot=native-select]):focus-visible]:bg-background',
);

/** Small "Saved" note that floats at the top-right corner of a field for a moment once its save has landed. */
export function SavedTick({ show, className }: { show: boolean; className?: string }) {
  return (
    <span aria-live="polite" className={cn('pointer-events-none absolute -top-2 right-0 z-10', className)}>
      {show && <span className="inline-flex animate-fade-in items-center gap-0.5 whitespace-nowrap rounded bg-surface px-1 text-2xs font-medium text-ok"><Check className="h-3 w-3" />Saved</span>}
    </span>
  );
}

/** Label on the left, value or control on the right. Used for the facts that are edited now and then. */
export function Row({ label, children, className, top }: { label: ReactNode; children: ReactNode; className?: string; top?: boolean }) {
  return (
    <div className={cn('flex gap-2 px-4', top ? 'items-start' : 'items-center', className)}>
      <span className={cn('w-[100px] shrink-0 text-xs font-medium text-ink-3', top && 'pt-2')}>{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/**
 * A value that reads as plain text and turns into a box when clicked or tabbed into.
 * Enter (⌘↵ in a multi-line box) or leaving the box saves; Esc puts the old value back. `onSave` only runs when the value really changed.
 */
export function Editable({ value, onSave, display, placeholder = '—', type = 'text', multiline, mono, label, className, big, step }:
  { value: string; onSave: (v: string) => Promise<unknown>; display?: ReactNode; placeholder?: string; type?: 'text' | 'number'; multiline?: boolean; mono?: boolean; label: string; className?: string; big?: boolean; step?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const cancelled = useRef(false);
  const [saved, track] = useSavedTick();
  const set = (v: string | null) => { draftRef.current = v; setDraft(v); };
  const commit = () => {
    const d = draftRef.current; set(null);
    if (cancelled.current) { cancelled.current = false; return; }
    if (d != null && d.trim() !== value.trim()) track(onSave(d.trim())).catch(() => {});
  };
  const type_ = big ? 'text-[17px] font-semibold leading-6 md:text-[17px]' : 'text-sm';
  const shared = {
    autoFocus: true, value: draft ?? '', placeholder: placeholder === '—' ? '' : placeholder, 'aria-label': label,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(e.target.value),
    onBlur: commit,
    onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => { if (!multiline) e.currentTarget.select(); },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Escape') { e.stopPropagation(); cancelled.current = true; e.currentTarget.blur(); }
      else if (e.key === 'Enter' && (!multiline || e.metaKey || e.ctrlKey)) { e.preventDefault(); e.currentTarget.blur(); }
    },
  };
  return (
    <div className={cn('relative -mx-2', className)}>
      {draft == null ? (
        <Button variant="ghost" aria-label={`${label}: ${value || 'not set'}. Edit`} onClick={() => set(value)} onFocus={e => { if (e.currentTarget.matches(':focus-visible')) set(value); }}
          className={cn('block w-full rounded-md px-2 text-left font-normal hover:border-line-strong hover:bg-transparent active:translate-y-0 dark:hover:bg-transparent', type_, multiline ? 'h-auto min-h-8 py-[5px] break-words whitespace-pre-wrap' : 'h-8 truncate',
            value ? 'text-ink' : 'text-ink-3 hover:text-ink-3', mono && value && 'code', type === 'number' && 'num')}>
          {value ? (display ?? value) : placeholder}
        </Button>
      ) : multiline
        ? <Textarea rows={Math.min(8, Math.max(2, Math.ceil((draft.length + 1) / 60) + (draft.match(/\n/g)?.length ?? 0)))} className={cn('px-2 py-[5px] leading-5', type_)} {...shared} />
        : <Input type={type} step={step} min={type === 'number' ? 0 : undefined} inputMode={type === 'number' ? 'decimal' : undefined} className={cn('h-8 px-2', type_, mono && 'code', type === 'number' && 'num')} {...shared} />}
      <SavedTick show={saved} className="right-2" />
    </div>
  );
}

/** Small copy-to-clipboard button for codes. */
export function CopyButton({ text, label = 'Copy', className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton size="xs" label={label} className={cn('text-ink-3', className)}
      onClick={async e => {
        e.preventDefault(); e.stopPropagation();
        try { await navigator.clipboard.writeText(text); setDone(true); toast.success(`Copied ${text}`); setTimeout(() => setDone(false), 1500); }
        catch { toast.error('Could not copy. Select the text and copy it by hand.'); }
      }}>
      {done ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
    </IconButton>
  );
}
