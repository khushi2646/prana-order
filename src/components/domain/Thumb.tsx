'use client';
import { useState } from 'react';
import { Gem } from 'lucide-react';
import { cn } from '@/lib/cn';
import { imageUrl } from '@/lib/domain';

/** Product image (Drive link, Cloudinary or direct URL) with lazy loading and a quiet placeholder. `size` = pixels requested. */
export function Thumb({ src, size = 480, alt = '', className, contain = true }: { src?: string | null; size?: number; alt?: string; className?: string; contain?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const url = imageUrl(src, size <= 64 ? 128 : size);
  const ok = url && failed !== url;
  return (
    <span className={cn('relative flex shrink-0 items-center justify-center overflow-hidden bg-white', !ok && 'bg-sunken', className)}>
      {ok
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={url} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(url)} className={cn('h-full w-full', contain ? 'object-contain' : 'object-cover')} />
        : <Gem className="h-1/3 max-h-8 w-1/3 max-w-8 text-ink-3/50" strokeWidth={1.5} />}
    </span>
  );
}
