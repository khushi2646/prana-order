'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, ImagePlus, Link2, Loader2, Maximize2, Plus, Trash2, Upload, X, ZoomIn, ZoomOut } from 'lucide-react';
import { cn } from '@/lib/cn';
import { uploadImage } from '@/lib/client';
import { imageUrl, type Product } from '@/lib/domain';
import { Button, IconButton, Input, LinkButton, Popover, Portal, toast } from '@/components/kit';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Thumb } from '@/components/domain';
import { useSavedTick, type ProductEditor } from './editor';
import { SavedTick } from './fields';

interface Shot { key: string; label: string; short: string; url: string }
const ADD: Shot = { key: 'add', label: 'New image', short: 'Add', url: '' };
/** "CAD image" stays as it is; "Reference image" becomes "reference image" inside a sentence. */
const lower = (label: string) => (label.startsWith('CAD') ? label : label.toLowerCase());
const looksLikeLink = (s: string) => /^https?:\/\/\S+\.\S+/.test(s);

// ── Full-size view ────────────────────────────────────────────────────────────

/** Full-screen image: ← → step through the pictures, click or Z zooms in (then scroll to move around), Esc closes. */
function Lightbox({ shots, index, onIndex, onClose }: { shots: Shot[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const [zoomed, setZoomed] = useState(false);
  const shot = shots[index];
  const step = useCallback((d: number) => { setZoomed(false); onIndex((index + d + shots.length) % shots.length); }, [index, shots.length, onIndex]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      else if (e.key === 'ArrowRight' && shots.length > 1) step(1);
      else if (e.key === 'ArrowLeft' && shots.length > 1) step(-1);
      else if (e.key.toLowerCase() === 'z') setZoomed(z => !z);
    };
    document.addEventListener('keydown', onKey, true);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey, true); document.body.style.overflow = prev; };
  }, [onClose, step, shots.length]);
  if (!shot) return null;
  return (
    <Portal>
      <div role="dialog" aria-modal="true" aria-label={shot.label} className="fixed inset-0 z-[60] flex animate-fade-in flex-col bg-canvas">
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
          <p className="min-w-0 truncate text-sm font-semibold text-ink">{shot.label}{shots.length > 1 && <span className="num ml-2 font-normal text-ink-3">{index + 1} of {shots.length}</span>}</p>
          <div className="flex items-center gap-0.5">
            <Button variant="ghost" onClick={() => setZoomed(z => !z)} icon={zoomed ? <ZoomOut /> : <ZoomIn />}><span className="hidden sm:inline">{zoomed ? 'Fit to screen' : 'Zoom in'}</span></Button>
            <LinkButton variant="ghost" href={shot.url} target="_blank" rel="noreferrer" icon={<ExternalLink />}><span className="hidden sm:inline">Open original</span></LinkButton>
            <IconButton size="md" label="Close (Esc)" onClick={onClose}><X /></IconButton>
          </div>
        </div>
        <div className={cn('relative min-h-0 flex-1 bg-white', zoomed ? 'overflow-auto' : 'overflow-hidden')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={shot.url} src={imageUrl(shot.url, 2400)} alt={shot.label} referrerPolicy="no-referrer" onClick={() => setZoomed(z => !z)}
            className={cn(zoomed ? 'w-[220%] max-w-none cursor-zoom-out' : 'h-full w-full cursor-zoom-in object-contain')} />
        </div>
        {shots.length > 1 && !zoomed && <>
          <IconButton size="lg" variant="secondary" label="Previous image (←)" onClick={() => step(-1)} className="absolute top-1/2 left-3 size-10 -translate-y-1/2 rounded-full shadow-lift"><ChevronLeft className="size-5" /></IconButton>
          <IconButton size="lg" variant="secondary" label="Next image (→)" onClick={() => step(1)} className="absolute top-1/2 right-3 size-10 -translate-y-1/2 rounded-full shadow-lift"><ChevronRight className="size-5" /></IconButton>
        </>}
        {shots.length > 1 && (
          <div className="flex shrink-0 justify-center gap-2 overflow-x-auto border-t border-line p-2">
            {shots.map((s, i) => (
              <Button key={s.key} variant="ghost" onClick={() => { setZoomed(false); onIndex(i); }} aria-label={s.label} aria-current={i === index}
                className={cn('size-12 shrink-0 overflow-hidden rounded-md border p-0', i === index ? 'border-ink ring-1 ring-ink' : 'border-line opacity-70 hover:opacity-100')}>
                <Thumb src={s.url} size={120} className="size-full" />
              </Button>
            ))}
          </div>
        )}
      </div>
    </Portal>
  );
}

// ── Link box (in a popover for a picture that exists, inline for an empty slot) ──

function LinkBox({ url, onSave, autoFocus }: { url: string; onSave: (url: string) => void; autoFocus?: boolean }) {
  const [value, setValue] = useState(url);
  const next = value.trim();
  const ok = looksLikeLink(next) && next !== url;
  return (
    <form className="flex gap-1.5" onSubmit={e => { e.preventDefault(); e.stopPropagation(); if (ok) onSave(next); }}>
      <Input size="sm" autoFocus={autoFocus} prefix={<Link2 />} className="min-w-0 flex-1" value={value} placeholder="Paste a Google Drive or image link" aria-label="Image link"
        onChange={e => setValue(e.target.value)} onFocus={e => e.currentTarget.select()}
        onPaste={e => { const t = e.clipboardData.getData('text').trim(); if (looksLikeLink(t) && t !== url) { e.preventDefault(); setValue(t); onSave(t); } }} />
      <Button size="sm" type="submit" variant="primary" disabled={!ok}>Save</Button>
    </form>
  );
}

// ── Viewer ────────────────────────────────────────────────────────────────────

/**
 * The design's pictures: one large stage, the CAD image, the reference image and any extra pictures as thumbnails underneath.
 * Click the stage to open it full size. Replace, link, open and remove sit on the stage; drop a file on it, or paste a picture anywhere on the page.
 */
export function Viewer({ product, editor }: { product: Product; editor: ProductEditor }) {
  const extra = useMemo(() => product.additionalImages ?? [], [product.additionalImages]);
  const slots = useMemo<Shot[]>(() => [
    { key: 'cad', label: 'CAD image', short: 'CAD', url: product.cadImageUrl ?? '' },
    { key: 'ref', label: 'Reference image', short: 'Reference', url: product.referenceImageUrl ?? '' },
    ...extra.map((url, i) => ({ key: `x${i}`, label: `Image ${i + 1}`, short: `Image ${i + 1}`, url })),
  ], [product.cadImageUrl, product.referenceImageUrl, extra]);
  const shots = useMemo(() => slots.filter(s => s.url), [slots]);

  const [picked, setPicked] = useState<string | null>(null);
  const sel = picked === 'add' ? ADD : slots.find(s => s.key === picked) ?? shots[0] ?? slots[0];
  const [zoom, setZoom] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [linking, setLinking] = useState(false);
  const [saved, track] = useSavedTick();
  const fileRef = useRef<HTMLInputElement>(null);
  const linkRef = useRef<HTMLButtonElement>(null);

  /** Save `url` into a slot ('' removes it). Returns the request so callers can add an Undo. */
  const put = useCallback((key: string, url: string, list = extra): Promise<unknown> => {
    if (key === 'cad') return editor.update({ cadImageUrl: url });
    if (key === 'ref') return editor.update({ referenceImageUrl: url || null });
    if (key === 'add') return editor.update({ additionalImages: [...list, url] });
    const i = Number(key.slice(1));
    return editor.update({ additionalImages: url ? list.map((u, idx) => (idx === i ? url : u)) : list.filter((_, idx) => idx !== i) });
  }, [editor, extra]);

  const set = useCallback((key: string, url: string) => {
    if (key === 'add') setPicked(`x${extra.length}`);
    track(put(key, url)).catch(() => {});
  }, [extra.length, put, track]);

  const remove = (shot: Shot) => {
    const before = extra, was = shot.url;
    if (shot.key.startsWith('x')) setPicked(null);
    track(put(shot.key, '')).then(() => toast.success(`${shot.label} removed`, {
      label: 'Undo', onClick: () => { void (shot.key.startsWith('x') ? editor.update({ additionalImages: before }) : put(shot.key, was)).catch(() => {}); },
    }), () => {});
  };

  const upload = useCallback(async (file: File | null | undefined, key: string) => {
    if (!file || !file.type.startsWith('image/')) { if (file) toast.error('That file is not a picture.'); return; }
    setBusy(true);
    try { set(key, await uploadImage(file)); } catch (e) { toast.error(e); } finally { setBusy(false); }
  }, [set]);

  // Paste a picture anywhere on the page: it fills the open slot when that is empty, otherwise it is added as one more image (never replaces).
  const pasteRef = useRef<(f: File) => void>(() => {});
  useEffect(() => { pasteRef.current = f => { const key = sel.url ? 'add' : sel.key; void upload(f, key).then(() => { if (sel.url) toast.info('Pasted picture added to the images'); }); }; });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith('image/'));
      if (!file || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      e.preventDefault(); pasteRef.current(file);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);

  const tool = 'bg-surface/95 text-ink-2';
  const what = sel.key === 'add' ? 'another image' : `the ${lower(sel.label)}`;

  return (
    <div>
      <div onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files?.[0], sel.key); }}
        className={cn('group/stage relative aspect-[4/3] w-full overflow-hidden rounded-lg border sm:aspect-[16/10] xl:aspect-square xl:max-h-[calc(100dvh-440px)] xl:min-h-[280px]',
          over ? 'border-ink bg-sunken' : sel.url ? 'border-line bg-white' : 'border-dashed border-line-strong bg-sunken/60')}>
        {sel.url ? (
          <>
            <Button variant="ghost" onClick={() => setZoom(Math.max(0, shots.findIndex(s => s.key === sel.key)))} aria-label={`Open ${lower(sel.label)} full size`} className="block size-full cursor-zoom-in rounded-none border-0 p-0 hover:bg-transparent active:translate-y-0 dark:hover:bg-transparent">
              <Thumb key={sel.url} src={sel.url} size={1200} alt={`${product.designNumber} ${sel.label}`} className="size-full" />
            </Button>
            <span className="pointer-events-none absolute left-2 top-2 rounded-md border border-line bg-surface/95 px-1.5 py-0.5 text-2xs font-medium text-ink-2">{sel.label}</span>
            <div className="absolute right-2 top-2 flex gap-1 transition-opacity focus-within:opacity-100 group-hover/stage:opacity-100 md:opacity-0">
              <IconButton variant="secondary" label="Replace image" className={tool} onClick={() => fileRef.current?.click()}><Upload /></IconButton>
              <IconButton ref={linkRef} variant="secondary" label="Change image link" className={tool} onClick={() => setLinking(l => !l)}><Link2 /></IconButton>
              <IconButton variant="secondary" label="Open original" className={tool} onClick={() => window.open(sel.url, '_blank', 'noopener,noreferrer')}><ExternalLink /></IconButton>
              <IconButton variant="secondary" label="Remove image" className={cn(tool, 'hover:text-danger')} onClick={() => remove(sel)}><Trash2 /></IconButton>
            </div>
            <span className="pointer-events-none absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface/95 text-ink-3 transition-opacity group-hover/stage:opacity-100 md:opacity-0"><Maximize2 className="h-3.5 w-3.5" /></span>
          </>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
            <Button variant="ghost" onClick={() => fileRef.current?.click()} className="h-auto flex-col gap-1.5 px-4 py-2 font-normal text-ink-3">
              <ImagePlus className="size-6" strokeWidth={1.5} />
              <span className="text-sm font-medium text-ink-2">Add {what}</span>
              <span className="text-xs">Drop a file here, paste a picture, or click to upload</span>
            </Button>
            <div className="w-full max-w-xs">
              <LinkBox key={sel.key} url="" onSave={url => set(sel.key, url)} />
              <p className="mt-1.5 text-2xs text-ink-3">Google Drive files must be shared as “Anyone with the link”.</p>
            </div>
          </div>
        )}
        {over && <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-surface/80 text-sm font-medium text-ink">Drop to {sel.url ? 'replace' : 'add'} {what}</div>}
        {busy && <div className="absolute inset-0 flex items-center justify-center gap-2 bg-surface/80 text-sm text-ink-2"><Loader2 className="h-4 w-4 animate-spin" />Uploading…</div>}
        <SavedTick show={saved} className="top-auto right-auto bottom-2 left-2" />
      </div>

      <Tabs value={sel.key} onValueChange={setPicked} className="mt-2 gap-0">
        <TabsList aria-label="Images" className="h-auto! w-full justify-start gap-2 overflow-x-auto rounded-none bg-transparent p-0.5">
          {[...slots, ADD].map(s => {
            const on = sel.key === s.key, add = s.key === 'add';
            return (
              <TabsTrigger key={s.key} value={s.key} aria-label={add ? 'Add an image' : s.url ? s.label : `Add ${lower(s.label)}`}
                className="group h-auto flex-none flex-col gap-0.5 rounded-md border-0 bg-transparent p-0 font-normal data-active:bg-transparent data-active:shadow-none dark:data-active:bg-transparent">
                <span className={cn('flex size-14 items-center justify-center overflow-hidden rounded-md border transition-colors',
                  on ? 'border-ink text-ink ring-1 ring-ink' : s.url ? 'border-line group-hover:border-line-strong' : 'border-dashed border-line-strong text-ink-3 group-hover:border-ink-3 group-hover:text-ink')}>
                  {s.url ? <Thumb src={s.url} size={160} className="size-full" /> : add ? <Plus className="size-4" /> : <ImagePlus className="size-4" strokeWidth={1.5} />}
                </span>
                <span className={cn('block w-14 truncate text-2xs', on ? 'font-medium text-ink' : 'text-ink-3')}>{s.short}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      <Popover anchor={linkRef} open={linking && !!sel.url} onClose={() => setLinking(false)} align="end" className="w-[340px] max-w-[calc(100vw-16px)] p-2.5">
        <p className="mb-1.5 text-xs font-medium text-ink-2">Link to {what}</p>
        <LinkBox key={sel.key + sel.url} url={sel.url} autoFocus onSave={url => { setLinking(false); set(sel.key, url); }} />
        <p className="mt-1.5 text-2xs text-ink-3">Google Drive files must be shared as “Anyone with the link”.</p>
      </Popover>

      <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { void upload(e.target.files?.[0], sel.key); e.target.value = ''; }} />
      {zoom != null && shots[zoom] && <Lightbox shots={shots} index={zoom} onIndex={setZoom} onClose={() => setZoom(null)} />}
    </div>
  );
}
