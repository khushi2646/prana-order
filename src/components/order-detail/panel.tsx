import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** 44px panel header: title, a quiet note beside it, actions on the right. */
export function PanelHead({ title, note, children, className }: { title: ReactNode; note?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex h-11 items-center justify-between gap-3 border-b border-line pl-4 pr-2.5', className)}>
      <h2 className="flex min-w-0 items-baseline gap-2 text-sm font-semibold text-ink"><span className="shrink-0">{title}</span>{note != null && <span className="num truncate text-xs font-normal text-ink-3">{note}</span>}</h2>
      {children && <div className="flex shrink-0 items-center gap-1">{children}</div>}
    </div>
  );
}
