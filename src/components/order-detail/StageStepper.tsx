'use client';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';
import { STAGES, STAGE_INDEX, type Stage } from '@/lib/domain';

const PHONE_LABEL: Record<Stage, string> = { cad: 'CAD', diamond_procurement: 'Procure', assorting: 'Assort', manufacturing: 'Mfg', order_received: 'Received' };

/** Five connected steps. Click any step to move the product there (forwards or back). */
export function StageStepper({ stage, onChange, className }: { stage: Stage; onChange: (s: Stage) => void; className?: string }) {
  const cur = STAGE_INDEX[stage] ?? 0;
  return (
    <div role="radiogroup" aria-label="Stage" className={cn('grid grid-cols-5', className)}>
      {STAGES.map((s, i) => {
        const done = i < cur, on = i === cur, received = on && i === STAGES.length - 1;
        return (
          <button key={s.value} type="button" role="radio" aria-checked={on} title={on ? `Current stage: ${s.label}` : `Move to ${s.label}`}
            onClick={() => { if (!on) onChange(s.value); }}
            className={cn('group relative flex min-w-0 flex-col items-center gap-1 rounded-md px-0.5 pb-1 pt-1.5 text-center transition-colors', !on && 'hover:bg-sunken/70')}>
            {i > 0 && <span aria-hidden className={cn('absolute right-1/2 top-[17px] h-0.5 w-full -translate-y-1/2', i <= cur ? 'bg-brand' : 'bg-line-strong')} />}
            <span className={cn('relative z-[1] flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 text-2xs font-semibold transition-colors',
              received ? 'border-ok bg-ok text-white' : done ? 'border-brand bg-brand text-brand-on' : on ? 'border-brand bg-surface text-brand shadow-focus' : 'border-line-strong bg-surface text-ink-3 group-hover:border-ink-3 group-hover:text-ink-2')}>
              {done || received ? <Check className="h-3 w-3" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cn('max-w-full truncate text-2xs sm:text-xs', on ? 'font-semibold text-ink' : done ? 'text-ink-2' : 'text-ink-3 group-hover:text-ink-2')}>
              <span className="sm:hidden">{PHONE_LABEL[s.value]}</span><span className="hidden sm:inline">{s.short}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
