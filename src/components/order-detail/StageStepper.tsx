'use client';
import { ArrowRight, Check } from 'lucide-react';
import { cn } from '@/lib/cn';
import { STAGES, STAGE_INDEX, type Stage } from '@/lib/domain';
import { Button } from '@/components/kit';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const PHONE_LABEL: Record<Stage, string> = { cad: 'CAD', diamond_procurement: 'Procure', assorting: 'Assort', manufacturing: 'Mfg', order_received: 'Recd' };

/** The five stages as one connected row (a single-choice ToggleGroup). `progress` also marks the stages already passed. */
export function StageTrack({ stage, onChange, progress, className }: { stage: Stage; onChange: (s: Stage) => void; progress?: boolean; className?: string }) {
  const cur = STAGE_INDEX[stage] ?? 0;
  return (
    <ToggleGroup type="single" variant="outline" spacing={0} aria-label="Stage" value={stage} onValueChange={v => { if (v && v !== stage) onChange(v as Stage); }}
      className={cn('h-9 w-full min-w-0 overflow-hidden rounded-md border border-border sm:h-8', className)}>
      {STAGES.map((s, i) => {
        const done = !!progress && i < cur, received = !!progress && i === cur && i === STAGES.length - 1;
        return (
          <ToggleGroupItem key={s.value} value={s.value} title={i === cur ? `Current stage: ${s.label}` : `Move to ${s.label}`}
            className={cn('h-full min-w-0 flex-1 gap-1 rounded-none! border-y-0! border-r-0! border-l! border-border px-1 text-2xs font-medium text-ink-3 first:border-l-0! sm:gap-1.5 sm:px-2 sm:text-xs',
              'data-[state=on]:bg-primary! data-[state=on]:font-semibold data-[state=on]:text-primary-foreground!',
              done && 'bg-muted text-ink-2', received && 'data-[state=on]:bg-ok! data-[state=on]:text-white!')}>
            {(done || received) && <Check className="size-3 shrink-0" strokeWidth={2.5} />}
            <span className="truncate sm:hidden">{PHONE_LABEL[s.value]}</span><span className="truncate max-sm:hidden">{s.short}</span>
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}

/**
 * Stage control of an order line: click any stage to move the product there (forwards or back);
 * the button on the right moves it one stage on.
 */
export function StageStepper({ stage, onChange, className }: { stage: Stage; onChange: (s: Stage) => void; className?: string }) {
  const next = STAGES[(STAGE_INDEX[stage] ?? 0) + 1];
  return (
    <div className={cn('flex flex-col gap-2 sm:flex-row sm:items-center', className)}>
      <StageTrack stage={stage} onChange={onChange} progress className="flex-1" />
      {next && (
        <Button onClick={() => onChange(next.value)} title={`Move to ${next.label}`} iconRight={<ArrowRight className="text-muted-foreground" />} className="h-9 shrink-0 sm:h-8 sm:w-[190px]">
          <span className="truncate">Move to {next.short}</span>
        </Button>
      )}
    </div>
  );
}
