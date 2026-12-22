'use client';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Input as UiInput } from '@/components/ui/input';
import { Popover } from './overlay';
import { CTL } from './core';

export interface ComboOption { value: string; label?: string; hint?: ReactNode; keywords?: string }

/**
 * Text input with a filtered suggestion list (type-ahead): a shadcn Input with a Popover list.
 * (shadcn's own Combobox picks from a closed list; this one also keeps free text, which stone sizes, refs and names need.)
 * Keyboard: ↑ ↓ Enter Esc, Tab accepts the highlighted row.
 * - `allowCustom` (default true): whatever is typed is kept as the value. Set false to force a choice from the list.
 * - `onCreate`: shows an "Add …" row when the typed text is not in the list.
 * - `onPick`: called with the full option when one is chosen (use it to auto-fill sibling fields).
 */
export function Combobox({ value, onChange, options, placeholder, size = 'md', allowCustom = true, onCreate, onPick, transform, className, invalid, autoFocus, disabled, emptyText, id, inputMode, onCommit }:
  { value: string; onChange: (v: string) => void; options: (string | ComboOption)[]; placeholder?: string; size?: 'sm' | 'md' | 'lg'; allowCustom?: boolean;
    onCreate?: (v: string) => void | Promise<void>; onPick?: (o: ComboOption) => void; transform?: (v: string) => string; className?: string; invalid?: boolean; autoFocus?: boolean; disabled?: boolean; emptyText?: string; id?: string; inputMode?: 'text' | 'decimal' | 'numeric' | 'tel';
    /** Called with the final text when the field is left (use it to tidy the value). */ onCommit?: (v: string) => void }) {
  const opts = useMemo<ComboOption[]>(() => options.map(o => (typeof o === 'string' ? { value: o } : o)), [options]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null); // null = not typing; show the committed value
  const [hi, setHi] = useState(0);
  const [moved, setMoved] = useState(false); // arrow keys used: only then does Enter take a suggestion in free-text mode
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const text = query ?? (allowCustom ? value : (opts.find(o => o.value === value)?.label ?? value));
  const filtered = useMemo(() => {
    const q = (query ?? '').trim().toLowerCase();
    if (!q) return opts.slice(0, 80);
    const starts: ComboOption[] = [], has: ComboOption[] = [];
    for (const o of opts) {
      const hay = `${o.label ?? o.value} ${o.keywords ?? ''}`.toLowerCase();
      if (hay.startsWith(q)) starts.push(o); else if (hay.includes(q)) has.push(o);
    }
    return [...starts, ...has].slice(0, 80);
  }, [opts, query]);
  const typed = (query ?? '').trim();
  const canCreate = !!onCreate && !!typed && !opts.some(o => (o.label ?? o.value).toLowerCase() === typed.toLowerCase());
  const rows = filtered.length + (canCreate ? 1 : 0);

  const reset = () => { setHi(0); setMoved(false); };
  useEffect(() => { listRef.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView({ block: 'nearest' }); }, [hi]);

  const pick = (o: ComboOption) => { onChange(o.value); onPick?.(o); setQuery(null); setOpen(false); };
  const create = async () => { const v = transform ? transform(typed) : typed; await onCreate?.(v); onChange(v); setQuery(null); setOpen(false); };
  const close = () => {
    if (query != null && !allowCustom) { const exact = opts.find(o => (o.label ?? o.value).toLowerCase() === typed.toLowerCase()); if (exact) onChange(exact.value); else if (!typed) onChange(''); }
    if (allowCustom && onCommit) onCommit(query ?? value);
    setQuery(null); setOpen(false);
  };

  return (
    <div className={cn('relative', className)}>
      <UiInput ref={inputRef} id={id} value={text} placeholder={placeholder} autoFocus={autoFocus} disabled={disabled} autoComplete="off" spellCheck={false} inputMode={inputMode}
        role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        aria-invalid={invalid || undefined} className={cn('pr-7', CTL[size])}
        onFocus={e => { reset(); setOpen(true); e.currentTarget.select(); }}
        onClick={() => setOpen(true)}
        onChange={e => { const v = transform ? transform(e.target.value) : e.target.value; reset(); setQuery(v); setOpen(true); if (allowCustom) onChange(v); }}
        onBlur={() => { setTimeout(() => { if (document.activeElement !== inputRef.current) close(); }, 120); }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) setOpen(true); else { setMoved(true); setHi(h => Math.min(h + 1, rows - 1)); } }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setMoved(true); setHi(h => Math.max(h - 1, 0)); }
          else if (e.key === 'Enter' && open && rows > 0 && (allowCustom ? moved : true)) { e.preventDefault(); if (hi < filtered.length) pick(filtered[hi]); else void create(); }
          else if (e.key === 'Enter' && open && allowCustom && query != null) { e.preventDefault(); close(); } // keep what was typed; never submit the surrounding form by accident
          else if (e.key === 'Tab' && open && query != null && filtered.length && hi < filtered.length && !allowCustom) pick(filtered[hi]);
          else if (e.key === 'Escape' && open) { e.stopPropagation(); close(); }
        }} />
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Popover anchor={inputRef} open={open && !disabled && (rows > 0 || !!emptyText)} onClose={close} matchWidth className="min-w-40">
        <div ref={listRef} id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1" onMouseDown={e => e.preventDefault()}>
          {filtered.map((o, i) => (
            <button key={o.value + i} type="button" data-i={i} onMouseEnter={() => setHi(i)} onClick={() => pick(o)}
              className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm', i === hi && 'bg-accent text-accent-foreground')}>
              <span className="min-w-0 flex-1 truncate">{o.label ?? o.value}</span>
              {o.hint && <span className="shrink-0 text-xs text-ink-3">{o.hint}</span>}
              {o.value === value && <Check className="size-3.5 shrink-0" />}
            </button>
          ))}
          {canCreate && (
            <button type="button" data-i={filtered.length} onMouseEnter={() => setHi(filtered.length)} onClick={() => void create()}
              className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm font-medium', hi === filtered.length && 'bg-accent')}>
              <Plus className="h-3.5 w-3.5" /> Add “{transform ? transform(typed) : typed}”
            </button>
          )}
          {rows === 0 && emptyText && <p className="px-2 py-2 text-sm text-muted-foreground">{emptyText}</p>}
        </div>
      </Popover>
    </div>
  );
}
