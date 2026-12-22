'use client';
// Catalogue filters: the facet list (left rail on wide screens, a sheet on phones) and the removable chips for what is switched on.
import { useMemo, useState, type ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { CATEGORIES, CATEGORY_MAP, PRODUCT_STATUSES } from '@/lib/catalog';
import { LOOK_SIZES, STATUS_TONE, type ProductLite } from '@/lib/domain';
import { Badge, Button, toneDot } from '@/components/kit';
import { NONE, type Counts, type Filters } from './model';

export interface FilterActions {
  toggleStatus: (s: string) => void;
  setCategory: (c: string) => void;
  setStyle: (s: string) => void;
  setLook: (l: string) => void;
  clearSearch: () => void;
  clearStatuses: () => void;
  clearAll: () => void;
}

function FacetRow({ label, count, active, onClick, dot, multi }: { label: string; count: number; active: boolean; onClick: () => void; dot?: string; multi?: boolean }) {
  return (
    <Button variant="ghost" size="sm" role={multi ? 'checkbox' : 'radio'} aria-checked={active} onClick={onClick}
      className={cn('h-7 w-full justify-start gap-2 px-2 text-left text-sm font-normal',
        active ? 'bg-muted font-medium text-foreground' : count ? 'text-ink-2' : 'text-muted-foreground/80')}>
      {dot && <span className={cn('size-1.5 shrink-0 rounded-full', dot, !count && !active && 'opacity-40')} />}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {active ? <Check className="size-3.5 text-foreground" strokeWidth={2.25} /> : <span className="num shrink-0 text-xs font-normal text-muted-foreground">{count}</span>}
    </Button>
  );
}

function FacetGroup({ title, onClear, children }: { title: string; onClear?: () => void; children: ReactNode }) {
  return (
    <section>
      <div className="mb-1 flex h-6 items-center justify-between pr-0.5 pl-2">
        <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
        {onClear && <Button variant="ghost" size="xs" onClick={onClear} className="h-5 px-1.5 font-normal text-muted-foreground">Clear</Button>}
      </div>
      <div role="group" aria-label={title} className="flex flex-col gap-px">{children}</div>
    </section>
  );
}

const STYLE_PREVIEW = 8;

/** Status, category, style and look size with live counts. Picking an option filters at once. */
export function Facets({ all, filters: f, counts, actions: a, className }: { all: ProductLite[]; filters: Filters; counts: Counts; actions: FilterActions; className?: string }) {
  const [allStyles, setAllStyles] = useState(false);

  const categories = useMemo(() => {
    const extra = [...new Set(all.map(p => p.category).filter((c): c is string => !!c && !CATEGORIES.includes(c)))].sort();
    return [...CATEGORIES, ...extra];
  }, [all]);
  const noCategory = counts.category.get('') ?? 0;

  // Style choices follow the category; without one, every style that is actually in use, most used first.
  const styles = useMemo(() => {
    const present = [...new Set(all.filter(p => p.style && (!f.category || p.category === f.category)).map(p => p.style as string))];
    const known = f.category ? (CATEGORY_MAP[f.category]?.styles ?? []).map(s => s.label) : [];
    const list = f.category
      ? [...known.filter(s => present.includes(s) || s === f.style), ...present.filter(s => !known.includes(s)).sort()]
      : present.sort((x, y) => (counts.style.get(y) ?? 0) - (counts.style.get(x) ?? 0) || x.localeCompare(y));
    if (f.style && !list.includes(f.style)) list.unshift(f.style);
    return list;
  }, [all, f.category, f.style, counts]);
  const shownStyles = allStyles || styles.length <= STYLE_PREVIEW + 1 ? styles : [...new Set([...styles.slice(0, STYLE_PREVIEW), ...(f.style ? [f.style] : [])])];

  return (
    <div className={cn('flex flex-col gap-5', className)}>
      <FacetGroup title="Status" onClear={f.statuses.length ? a.clearStatuses : undefined}>
        {PRODUCT_STATUSES.map(s => <FacetRow key={s} multi label={s} dot={toneDot(STATUS_TONE[s] ?? 'neutral')} count={counts.status.get(s) ?? 0} active={f.statuses.includes(s)} onClick={() => a.toggleStatus(s)} />)}
      </FacetGroup>

      <FacetGroup title="Category" onClear={f.category ? () => a.setCategory('') : undefined}>
        {categories.map(c => <FacetRow key={c} label={c} count={counts.category.get(c) ?? 0} active={f.category === c} onClick={() => a.setCategory(f.category === c ? '' : c)} />)}
        {noCategory > 0 && !f.category && <p className="flex h-7 items-center justify-between px-2 text-sm text-muted-foreground"><span>No category</span><span className="num text-xs">{noCategory}</span></p>}
      </FacetGroup>

      <FacetGroup title="Look size" onClear={f.look ? () => a.setLook('') : undefined}>
        {LOOK_SIZES.map(v => <FacetRow key={v} label={v} count={counts.look.get(v) ?? 0} active={f.look === v} onClick={() => a.setLook(f.look === v ? '' : v)} />)}
        <FacetRow label="Not set" count={counts.look.get(NONE) ?? 0} active={f.look === NONE} onClick={() => a.setLook(f.look === NONE ? '' : NONE)} />
      </FacetGroup>

      {styles.length > 0 && (
        <FacetGroup title={f.category ? `${f.category} styles` : 'Style'} onClear={f.style ? () => a.setStyle('') : undefined}>
          {shownStyles.map(s => <FacetRow key={s} label={s} count={counts.style.get(s) ?? 0} active={f.style === s} onClick={() => a.setStyle(f.style === s ? '' : s)} />)}
          {shownStyles.length < styles.length && <Button variant="ghost" size="sm" onClick={() => setAllStyles(true)} className="h-7 justify-start px-2 font-normal text-muted-foreground">Show all {styles.length}</Button>}
          {allStyles && styles.length > STYLE_PREVIEW + 1 && <Button variant="ghost" size="sm" onClick={() => setAllStyles(false)} className="h-7 justify-start px-2 font-normal text-muted-foreground">Show fewer</Button>}
        </FacetGroup>
      )}
    </div>
  );
}

// ── Active filters as chips ───────────────────────────────────────────────────

function Pill({ kind, children, onRemove }: { kind: string; children: ReactNode; onRemove: () => void }) {
  return (
    <Badge tone="neutral" size="md" className="h-6 max-w-[220px] shrink-0 gap-0 rounded-md border border-border bg-card py-0 pr-0 pl-2 text-xs font-normal text-foreground">
      <span className="mr-1 text-muted-foreground">{kind}</span>
      <span className="truncate font-medium">{children}</span>
      <Button variant="ghost" size="xs" aria-label={`Remove filter: ${kind}`} title="Remove this filter" onClick={onRemove} className="ml-0.5 size-6 rounded-l-none p-0 text-muted-foreground"><X className="size-3" /></Button>
    </Badge>
  );
}

export const activeCount = (f: Filters) => f.statuses.length + (f.category ? 1 : 0) + (f.style ? 1 : 0) + (f.look ? 1 : 0);

/** One removable chip per filter that is on, then "Clear all". Renders nothing when no filter is on. */
export function ActiveFilters({ filters: f, actions: a, className }: { filters: Filters; actions: FilterActions; className?: string }) {
  const q = f.q.trim();
  if (!q && !activeCount(f)) return null;
  return (
    <div className={cn('flex items-center gap-1.5', className)}>
      {q && <Pill kind="Search" onRemove={a.clearSearch}>{q}</Pill>}
      {f.statuses.map(s => <Pill key={s} kind="Status" onRemove={() => a.toggleStatus(s)}>{s}</Pill>)}
      {f.category && <Pill kind="Category" onRemove={() => a.setCategory('')}>{f.category}</Pill>}
      {f.style && <Pill kind="Style" onRemove={() => a.setStyle('')}>{f.style}</Pill>}
      {f.look && <Pill kind="Look" onRemove={() => a.setLook('')}>{f.look === NONE ? 'Not set' : f.look}</Pill>}
      <Button variant="ghost" size="xs" onClick={a.clearAll} className="shrink-0 text-muted-foreground">Clear all</Button>
    </div>
  );
}
