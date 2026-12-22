'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Modal } from '@/components/kit';
import { Thumb } from '@/components/domain';

/** A product picture at full size. More than one picture: pick from the strip underneath. */
export function ImageLightbox({ images, title, subtitle, href, onClose }: { images: string[]; title: string; subtitle?: string; href?: string | null; onClose: () => void }) {
  const [i, setI] = useState(0);
  return (
    <Modal open onClose={onClose} width="xl" title={<span className="flex items-baseline gap-2.5"><span className="code">{title}</span>{subtitle && <span className="truncate text-sm font-normal text-ink-3">{subtitle}</span>}</span>}>
      <div tabIndex={-1} onKeyDown={e => { if (e.key === 'ArrowRight') setI(n => Math.min(images.length - 1, n + 1)); else if (e.key === 'ArrowLeft') setI(n => Math.max(0, n - 1)); }}>
        <Thumb key={images[i]} src={images[i]} size={1600} alt={title} className="h-[62vh] w-full rounded-md border border-line" />
        <div className="mt-3 flex items-center gap-2">
          {images.length > 1 && images.map((src, n) => (
            <button key={src + n} type="button" onClick={() => setI(n)} aria-label={`Picture ${n + 1}`} aria-pressed={n === i}
              className={cn('rounded-md border p-px transition-colors', n === i ? 'border-ink' : 'border-line hover:border-line-strong')}>
              <Thumb src={src} size={96} className="h-11 w-11 rounded" />
            </button>
          ))}
          {href && <Link href={href} className="ml-auto flex items-center gap-0.5 text-sm font-medium text-ink-2 hover:text-ink">Open in the catalogue<ArrowUpRight className="h-3.5 w-3.5" /></Link>}
        </div>
      </div>
    </Modal>
  );
}
