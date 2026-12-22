'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Plus, X } from 'lucide-react';
import type { Product } from '@/lib/domain';
import { Card, IconButton, Modal, confirm, toast } from '@/components/ui';
import { ImageField, Thumb } from '@/components/domain';
import { useSavedTick, type ProductEditor } from './editor';
import { FieldBox } from './fields';

/**
 * ImageField that saves itself. Uploads, drops and pastes save at once; a typed or pasted link saves
 * shortly after the last keystroke (or as soon as the box loses focus).
 */
function SavedImage({ label, value, onSave, hint, aspect, onZoom }: { label: string; value: string; onSave: (url: string) => Promise<unknown>; hint?: string; aspect?: string; onZoom: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [saved, track] = useSavedTick();
  const saveRef = useRef(onSave);
  useEffect(() => { saveRef.current = onSave; });

  const flush = () => {
    clearTimeout(timer.current);
    const d = draftRef.current; draftRef.current = null; setDraft(null);
    if (d == null || d === value) return;
    const before = value;
    track(saveRef.current(d)).then(() => {
      if (!d && before) toast.success(`${label} removed`, { label: 'Undo', onClick: () => { void saveRef.current(before).catch(() => {}); } });
    }, () => {});
  };
  const flushRef = useRef(flush);
  useEffect(() => { flushRef.current = flush; });
  useEffect(() => () => { if (draftRef.current != null) flushRef.current(); }, []);

  const change = (url: string) => {
    draftRef.current = url; setDraft(url);
    clearTimeout(timer.current); timer.current = setTimeout(() => flushRef.current(), 700);
  };
  const shown = draft ?? value;
  return (
    <FieldBox label={label} saved={saved}
      action={shown ? <a href={shown} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-ink">Open original<ExternalLink className="h-3 w-3" /></a> : undefined}>
      <div onBlur={() => { if (draftRef.current != null) flush(); }}
        onClick={e => { if ((e.target as HTMLElement).tagName === 'IMG') onZoom(); }} className="[&_img]:cursor-zoom-in">
        <ImageField value={shown} onChange={change} hint={hint} aspect={aspect} />
      </div>
    </FieldBox>
  );
}

interface Shot { label: string; url: string }

function Viewer({ shots, index, onIndex, onClose }: { shots: Shot[]; index: number | null; onIndex: (i: number) => void; onClose: () => void }) {
  const open = index != null && !!shots[index];
  useEffect(() => {
    if (!open || shots.length < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') onIndex((index! + 1) % shots.length);
      else if (e.key === 'ArrowLeft') onIndex((index! - 1 + shots.length) % shots.length);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, index, shots.length, onIndex]);
  if (!open) return null;
  const shot = shots[index!];
  return (
    <Modal open onClose={onClose} width="xl" title={<span className="flex items-center gap-2">{shot.label}{shots.length > 1 && <span className="num text-sm font-normal text-ink-3">{index! + 1} of {shots.length}</span>}</span>}
      footer={<a href={shot.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline">Open original<ExternalLink className="h-3.5 w-3.5" /></a>}>
      <div className="relative">
        <Thumb key={shot.url} src={shot.url} size={1600} alt={shot.label} className="h-[62vh] w-full rounded-lg" />
        {shots.length > 1 && <>
          <IconButton label="Previous image (←)" variant="secondary" size="md" className="absolute left-2 top-1/2 -translate-y-1/2" onClick={() => onIndex((index! - 1 + shots.length) % shots.length)}><ChevronLeft className="h-4 w-4" /></IconButton>
          <IconButton label="Next image (→)" variant="secondary" size="md" className="absolute right-2 top-1/2 -translate-y-1/2" onClick={() => onIndex((index! + 1) % shots.length)}><ChevronRight className="h-4 w-4" /></IconButton>
        </>}
      </div>
    </Modal>
  );
}

export function Gallery({ product, editor }: { product: Product; editor: ProductEditor }) {
  const [zoom, setZoom] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const extra = useMemo(() => product.additionalImages ?? [], [product.additionalImages]);

  const shots = useMemo<Shot[]>(() => [
    ...(product.cadImageUrl ? [{ label: 'CAD image', url: product.cadImageUrl }] : []),
    ...(product.referenceImageUrl ? [{ label: 'Reference image', url: product.referenceImageUrl }] : []),
    ...extra.map((url, i) => ({ label: `Image ${i + 1}`, url })),
  ], [product.cadImageUrl, product.referenceImageUrl, extra]);
  const open = (url: string) => { const i = shots.findIndex(s => s.url === url); if (i >= 0) setZoom(i); };

  const removeExtra = async (i: number) => {
    if (!(await confirm({ title: 'Remove this image?', message: 'It is only taken off this product. The file itself is not deleted.', danger: true, confirmLabel: 'Remove' }))) return;
    void editor.update({ additionalImages: extra.filter((_, idx) => idx !== i) }).catch(() => {});
  };

  return (
    <Card className="space-y-4">
      <SavedImage label="CAD image" aspect="aspect-square" value={product.cadImageUrl ?? ''} onZoom={() => open(product.cadImageUrl ?? '')}
        hint="Google Drive files must be shared as “Anyone with the link”."
        onSave={url => editor.update({ cadImageUrl: url })} />

      <SavedImage label="Reference image" aspect={product.referenceImageUrl ? 'aspect-[4/3]' : 'aspect-[5/2]'} value={product.referenceImageUrl ?? ''} onZoom={() => open(product.referenceImageUrl ?? '')}
        onSave={url => editor.update({ referenceImageUrl: url || null })} />

      <FieldBox label={<>More images{extra.length > 0 && <span className="num ml-1.5 text-ink-3">{extra.length}</span>}</>}>
        <div className="grid grid-cols-4 gap-2">
          {extra.map((url, i) => (
            <div key={url + i} className="group relative">
              <button type="button" onClick={() => open(url)} title="View larger" className="block w-full cursor-zoom-in overflow-hidden rounded-md border border-line">
                <Thumb src={url} size={240} className="aspect-square w-full" />
              </button>
              <button type="button" title="Remove image" aria-label="Remove image" onClick={() => void removeExtra(i)}
                className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-surface text-ink-3 shadow-card hover:text-danger sm:opacity-0 sm:focus:opacity-100 sm:group-hover:opacity-100">
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setAdding(a => !a)} aria-expanded={adding} title="Add an image"
            className="flex aspect-square w-full items-center justify-center rounded-md border border-dashed border-line-strong text-ink-3 transition-colors hover:border-ink-3 hover:text-ink">
            <Plus className="h-4 w-4" />
          </button>
        </div>
        {adding && (
          <div className="mt-2 animate-fade-in">
            <AddImage onAdd={url => { setAdding(false); void editor.update({ additionalImages: [...extra, url] }).catch(() => {}); }} />
          </div>
        )}
      </FieldBox>

      <Viewer shots={shots} index={zoom} onIndex={setZoom} onClose={() => setZoom(null)} />
    </Card>
  );
}

/** Blank ImageField for one more picture: adds it once a link has been pasted or a file uploaded. */
function AddImage({ onAdd }: { onAdd: (url: string) => void }) {
  const [value, setValue] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (url: string) => {
    setValue(url); clearTimeout(timer.current);
    if (/^https?:\/\/\S+\.\S+/.test(url)) timer.current = setTimeout(() => onAdd(url), 700);
  };
  return <ImageField value={value} onChange={change} aspect="aspect-[16/9]" hint="Upload, drop or paste a picture, or paste a link. It is added automatically." />;
}
