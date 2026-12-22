'use client';
/** Dialog-type compositions built from shadcn/ui: Sheet (Drawer), Dialog (Modal), AlertDialog (confirm), Sonner (toast), Popover, DropdownMenu (Menu). */
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { toast as sonner } from 'sonner';
import { cn } from '@/lib/cn';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Popover as UiPopover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Toaster } from '@/components/ui/sonner';
import { Button, Input } from './core';

export function Portal({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  return mounted ? createPortal(children, document.body) : null;
}

// ── Drawer: a right-hand Sheet (full width on phones) with a scrolling body and a pinned footer ──

export function Drawer({ open, onClose, title, subtitle, children, footer, width = 'md', onSubmit }:
  { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; width?: 'sm' | 'md' | 'lg' | 'xl'; onSubmit?: () => void }) {
  const w = { sm: 'sm:max-w-md!', md: 'sm:max-w-xl!', lg: 'sm:max-w-3xl!', xl: 'sm:max-w-5xl!' }[width];
  const Body = onSubmit ? 'form' : 'div';
  return (
    <Sheet open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <SheetContent side="right" aria-describedby={undefined} className={cn('w-full gap-0 p-0 data-[side=right]:w-full', w)}>
        <Body className="flex min-h-0 flex-1 flex-col"
          onSubmit={onSubmit ? (e: React.FormEvent) => { e.preventDefault(); e.stopPropagation(); onSubmit(); } : undefined}
          onKeyDown={onSubmit ? (e: React.KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); onSubmit(); } } : undefined}>
          <SheetHeader className="gap-0.5 border-b px-5 py-3.5 pr-12">
            <SheetTitle className="truncate text-base">{title}</SheetTitle>
            {subtitle && <SheetDescription className="truncate">{subtitle}</SheetDescription>}
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
          {footer && <SheetFooter className="mt-0 flex-row items-center justify-end gap-2 border-t px-5 py-3">{footer}</SheetFooter>}
        </Body>
      </SheetContent>
    </Sheet>
  );
}

// ── Modal: a centred Dialog ───────────────────────────────────────────────────

export function Modal({ open, onClose, title, children, footer, width = 'md' }:
  { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; width?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const w = { sm: 'sm:max-w-sm', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' }[width];
  return (
    <Dialog open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent aria-describedby={undefined} className={cn('flex max-h-[90vh] flex-col gap-0 p-0', w)}>
        <DialogHeader className={cn('border-b px-5 py-3.5 pr-12', !title && 'sr-only')}><DialogTitle>{title ?? 'Dialog'}</DialogTitle></DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <DialogFooter className="border-t px-5 py-3">{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}

// ── confirm(): promise-based AlertDialog, optionally asking for the password ──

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
    <AlertDialog open onOpenChange={o => { if (!o) done(false); }}>
      <AlertDialogContent size="sm">
        <form onSubmit={e => { e.preventDefault(); submit(); }} className="contents">
          <AlertDialogHeader>
            <AlertDialogTitle>{state.title}</AlertDialogTitle>
            {state.message ? <AlertDialogDescription asChild><div>{state.message}</div></AlertDialogDescription> : <AlertDialogDescription className="sr-only">{state.title}</AlertDialogDescription>}
          </AlertDialogHeader>
          {state.askPassword && <Input type="password" autoFocus placeholder="App password" value={pw} onChange={e => setPw(e.target.value)} />}
          <AlertDialogFooter>
            <AlertDialogCancel type="button">{state.cancelLabel ?? 'Cancel'}</AlertDialogCancel>
            <Button type="submit" autoFocus={!state.askPassword} variant={state.danger ? 'danger' : 'primary'} disabled={state.askPassword && !pw}>{state.confirmLabel ?? 'Confirm'}</Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ── Toasts (Sonner) ───────────────────────────────────────────────────────────

type ToastAction = { label: string; onClick: () => void };
const opts = (action?: ToastAction, duration?: number) => ({ duration: action ? 6000 : duration, action: action ? { label: action.label, onClick: action.onClick } : undefined });
/** `toast.success('Saved')`, `toast.error(err)`, `toast.success('Deleted', { label: 'Undo', onClick })` */
export const toast = {
  success: (message: ReactNode, action?: ToastAction) => { sonner.success(message, opts(action, 2600)); },
  info: (message: ReactNode, action?: ToastAction) => { sonner.info(message, opts(action, 3200)); },
  error: (err: unknown, action?: ToastAction) => { sonner.error(err instanceof Error ? err.message : String(err), opts(action, 5000)); },
};

/** Mount once near the root. */
export function OverlayHost() { return <><ConfirmHost /><Toaster position="bottom-center" offset={{ bottom: 20 }} mobileOffset={{ bottom: 72 }} /></>; }

// ── Popover + Menu ────────────────────────────────────────────────────────────

/** Floats `children` next to an anchor element (shadcn Popover). Focus stays where it was, so it suits type-ahead lists. */
export function Popover({ anchor, open, onClose, children, align = 'start', matchWidth, className }:
  { anchor: React.RefObject<HTMLElement | null>; open: boolean; onClose: () => void; children: ReactNode; align?: 'start' | 'end'; matchWidth?: boolean; className?: string }) {
  return (
    <UiPopover open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <PopoverAnchor virtualRef={anchor as React.RefObject<HTMLElement>} />
      <PopoverContent align={align} sideOffset={4} collisionPadding={8}
        onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => e.preventDefault()}
        onInteractOutside={e => { if (anchor.current?.contains(e.target as Node)) e.preventDefault(); }}
        className={cn('w-auto gap-0 overflow-hidden p-0', matchWidth && 'w-(--radix-popover-trigger-width)', className)}>
        {children}
      </PopoverContent>
    </UiPopover>
  );
}

export interface MenuItem { label: ReactNode; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean; separatorBefore?: boolean; hint?: ReactNode; active?: boolean }
/** Dropdown menu from a list of items (shadcn DropdownMenu). `trigger` renders the button: `<Menu items={…} trigger={() => <IconButton label="More">…</IconButton>} />` */
export function Menu({ items, trigger, align = 'end', className }: { items: MenuItem[]; trigger: (toggle: () => void, open: boolean) => ReactNode; align?: 'start' | 'end'; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild><span className={cn('inline-flex', className)} onClick={e => e.stopPropagation()}>{trigger(NOOP, open)}</span></DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="min-w-44" onClick={e => e.stopPropagation()}>
        {items.map((it, i) => (
          <span key={i} className="contents">
            {it.separatorBefore && <DropdownMenuSeparator />}
            <DropdownMenuItem disabled={it.disabled} variant={it.danger ? 'destructive' : 'default'} onSelect={() => it.onSelect()}>
              {it.icon}<span className="flex-1">{it.label}</span>
              {it.active && <Check />}
              {it.hint && <DropdownMenuShortcut>{it.hint}</DropdownMenuShortcut>}
            </DropdownMenuItem>
          </span>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
const NOOP = () => {};
