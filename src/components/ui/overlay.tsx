'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Info, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button, IconButton, Input } from './core';

// ── Portal + overlay stack (so Escape closes only the top-most layer) ─────────

export function Portal({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  return mounted ? createPortal(children, document.body) : null;
}

const stack: symbol[] = [];
function useOverlay(open: boolean, onClose: () => void) {
  const id = useRef(Symbol());
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const me = id.current;
    stack.push(me);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && stack[stack.length - 1] === me) { e.stopPropagation(); closeRef.current(); } };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); const i = stack.indexOf(me); if (i >= 0) stack.splice(i, 1); if (!stack.length) document.body.style.overflow = prev; };
  }, [open]);
}

// ── Drawer (right-side panel; full-width sheet on phones) ─────────────────────

export function Drawer({ open, onClose, title, subtitle, children, footer, width = 'md', onSubmit }:
  { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; width?: 'sm' | 'md' | 'lg' | 'xl'; onSubmit?: () => void }) {
  useOverlay(open, onClose);
  if (!open) return null;
  const w = { sm: 'sm:max-w-md', md: 'sm:max-w-xl', lg: 'sm:max-w-3xl', xl: 'sm:max-w-5xl' }[width];
  const Body = onSubmit ? 'form' : 'div';
  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex justify-end">
        <div className="absolute inset-0 animate-fade-in bg-black/40 backdrop-blur-[1px]" onClick={onClose} />
        <Body role="dialog" aria-modal="true"
          onSubmit={onSubmit ? (e: React.FormEvent) => { e.preventDefault(); onSubmit(); } : undefined}
          onKeyDown={onSubmit ? (e: React.KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); onSubmit(); } } : undefined}
          className={cn('relative flex h-full w-full animate-slide-in-right flex-col bg-surface shadow-pop', w)}>
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
            <div className="min-w-0">
              <h2 className="truncate text-[17px] font-semibold leading-6 text-ink">{title}</h2>
              {subtitle && <p className="mt-0.5 truncate text-sm text-ink-3">{subtitle}</p>}
            </div>
            <IconButton label="Close (Esc)" onClick={onClose}><X className="h-4 w-4" /></IconButton>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
          {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-sunken/50 px-5 py-3">{footer}</div>}
        </Body>
      </div>
    </Portal>
  );
}

// ── Modal (centred dialog) ────────────────────────────────────────────────────

export function Modal({ open, onClose, title, children, footer, width = 'md' }:
  { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; width?: 'sm' | 'md' | 'lg' | 'xl' }) {
  useOverlay(open, onClose);
  if (!open) return null;
  const w = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[width];
  return (
    <Portal>
      <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-6">
        <div className="absolute inset-0 animate-fade-in bg-black/40 backdrop-blur-[1px]" onClick={onClose} />
        <div role="dialog" aria-modal="true" className={cn('relative flex max-h-[90vh] w-full animate-pop-in flex-col rounded-t-xl bg-surface shadow-pop sm:rounded-xl', w)}>
          {title && (
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
              <h2 className="text-[17px] font-semibold text-ink">{title}</h2>
              <IconButton label="Close (Esc)" onClick={onClose}><X className="h-4 w-4" /></IconButton>
            </div>
          )}
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
        </div>
      </div>
    </Portal>
  );
}

// ── confirm(): promise-based confirmation, optionally asking for the password ──

interface ConfirmOptions { title: string; message?: ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean; askPassword?: boolean }
type ConfirmState = (ConfirmOptions & { resolve: (v: boolean | string) => void }) | null;
let setConfirmState: ((s: ConfirmState) => void) | null = null;

/** `if (await confirm({ title: 'Delete order?', danger: true })) …`  With `askPassword`, resolves to the typed password (or false). */
export function confirm(opts: ConfirmOptions & { askPassword: true }): Promise<string | false>;
export function confirm(opts: ConfirmOptions): Promise<boolean>;
export function confirm(opts: ConfirmOptions): Promise<boolean | string> {
  return new Promise(resolve => { if (setConfirmState) setConfirmState({ ...opts, resolve }); else resolve(false); });
}

function ConfirmHost() {
  const [state, setState] = useState<ConfirmState>(null);
  const [pw, setPw] = useState('');
  useEffect(() => { setConfirmState = s => { setPw(''); setState(s); }; return () => { setConfirmState = null; }; }, []);
  const done = useCallback((v: boolean | string) => { state?.resolve(v); setState(null); }, [state]);
  if (!state) return null;
  const submit = () => done(state.askPassword ? (pw ? pw : false) : true);
  return (
    <Modal open onClose={() => done(false)} width="sm">
      <form onSubmit={e => { e.preventDefault(); submit(); }}>
        <div className="flex gap-3">
          <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', state.danger ? 'bg-danger-soft text-danger' : 'bg-brand-soft text-brand')}>
            {state.danger ? <AlertTriangle className="h-4 w-4" /> : <Info className="h-4 w-4" />}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-md font-semibold text-ink">{state.title}</h3>
            {state.message && <div className="mt-1 text-sm leading-relaxed text-ink-2">{state.message}</div>}
            {state.askPassword && <Input className="mt-3" type="password" autoFocus placeholder="App password" value={pw} onChange={e => setPw(e.target.value)} />}
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => done(false)}>{state.cancelLabel ?? 'Cancel'}</Button>
          <Button type="submit" autoFocus={!state.askPassword} variant={state.danger ? 'danger' : 'primary'} disabled={state.askPassword && !pw}>{state.confirmLabel ?? 'Confirm'}</Button>
        </div>
      </form>
    </Modal>
  );
}

// ── Toasts ────────────────────────────────────────────────────────────────────

interface ToastItem { id: number; kind: 'success' | 'error' | 'info'; message: ReactNode; action?: { label: string; onClick: () => void } }
let pushToast: ((t: Omit<ToastItem, 'id'>, ms: number) => void) | null = null;
const show = (kind: ToastItem['kind'], ms: number) => (message: ReactNode, action?: ToastItem['action']) => pushToast?.({ kind, message, action }, action ? 6000 : ms);
/** `toast.success('Saved')`, `toast.error(err)`, `toast.success('Deleted', { label: 'Undo', onClick })` */
export const toast = {
  success: show('success', 2600),
  info: show('info', 3200),
  error: (err: unknown, action?: ToastItem['action']) => show('error', 5000)(err instanceof Error ? err.message : String(err), action),
};

function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    let n = 0;
    pushToast = (t, ms) => { const id = ++n; setItems(l => [...l.slice(-3), { ...t, id }]); setTimeout(() => setItems(l => l.filter(x => x.id !== id)), ms); };
    return () => { pushToast = null; };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[80] flex flex-col items-center gap-2 px-4">
      {items.map(t => (
        <div key={t.id} role="status" className="pointer-events-auto flex max-w-md animate-rise-in items-center gap-2.5 rounded-lg bg-ink py-2 pl-3 pr-2 text-sm text-canvas shadow-pop">
          <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded-full', t.kind === 'error' ? 'bg-danger text-white' : t.kind === 'success' ? 'bg-ok text-white' : 'bg-info text-white')}>
            {t.kind === 'error' ? <X className="h-3 w-3" /> : t.kind === 'success' ? <Check className="h-3 w-3" /> : <Info className="h-3 w-3" />}
          </span>
          <span className="min-w-0 flex-1 pr-1">{t.message}</span>
          {t.action && <button type="button" onClick={() => { t.action!.onClick(); setItems(l => l.filter(x => x.id !== t.id)); }} className="shrink-0 rounded px-2 py-0.5 font-semibold text-canvas underline-offset-2 hover:underline">{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

/** Mount once near the root. */
export function OverlayHost() { return <Portal><ConfirmHost /><ToastHost /></Portal>; }

// ── Popover + Menu ────────────────────────────────────────────────────────────

/** Positions `children` under (or above) an anchor element, in a portal. Closes on outside click / Escape. */
export function Popover({ anchor, open, onClose, children, align = 'start', matchWidth, className }:
  { anchor: React.RefObject<HTMLElement | null>; open: boolean; onClose: () => void; children: ReactNode; align?: 'start' | 'end'; matchWidth?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; up: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = anchor.current?.getBoundingClientRect(); if (!r) return;
      const h = ref.current?.offsetHeight ?? 240, w = ref.current?.offsetWidth ?? r.width;
      const up = r.bottom + h + 8 > window.innerHeight && r.top > h + 8;
      let left = align === 'end' ? r.right - w : r.left;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      setPos({ top: up ? r.top - h - 4 : r.bottom + 4, left, width: r.width, up });
    };
    // Keep re-measuring briefly: the anchor may still be sliding in with a drawer.
    place(); let raf = 0; const t0 = performance.now();
    const tick = () => { place(); if (performance.now() - t0 < 400) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    window.addEventListener('scroll', place, true); window.addEventListener('resize', place);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [open, anchor, align]);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { const t = e.target as Node; if (!ref.current?.contains(t) && !anchor.current?.contains(t)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key, true); };
  }, [open, onClose, anchor]);
  if (!open) return null;
  return (
    <Portal>
      <div ref={ref} style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, minWidth: matchWidth ? pos?.width : undefined, width: matchWidth ? pos?.width : undefined }}
        className={cn('z-[70] animate-pop-in overflow-hidden rounded-lg bg-raised shadow-pop', className)}>
        {children}
      </div>
    </Portal>
  );
}

export interface MenuItem { label: ReactNode; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean; separatorBefore?: boolean; hint?: ReactNode; active?: boolean }
/** Dropdown menu. `trigger` receives the toggle handler: `<Menu items={…} trigger={(toggle) => <IconButton onClick={toggle} …/>} />` */
export function Menu({ items, trigger, align = 'end', className }: { items: MenuItem[]; trigger: (toggle: () => void, open: boolean) => ReactNode; align?: 'start' | 'end'; className?: string }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  return (
    <>
      <span ref={anchor} className={cn('inline-flex', className)} onClick={e => e.stopPropagation()}>{trigger(() => setOpen(o => !o), open)}</span>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} align={align} className="min-w-44 py-1">
        {items.map((it, i) => (
          <div key={i}>
            {it.separatorBefore && <div className="my-1 border-t border-line" />}
            <button type="button" disabled={it.disabled} onClick={e => { e.stopPropagation(); setOpen(false); it.onSelect(); }}
              className={cn('flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-base transition-colors disabled:opacity-40 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0',
                it.danger ? 'text-danger hover:bg-danger-soft' : 'text-ink hover:bg-sunken')}>
              {it.icon}<span className="flex-1">{it.label}</span>
              {it.active && <Check className="h-4 w-4 text-brand" />}
              {it.hint && <span className="text-xs text-ink-3">{it.hint}</span>}
            </button>
          </div>
        ))}
      </Popover>
    </>
  );
}
