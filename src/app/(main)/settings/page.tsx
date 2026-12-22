'use client';
import { Suspense, useCallback } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Gem, Hash, Keyboard, Palette, ShieldAlert, Tags } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button, Page } from '@/components/kit';
import { Separator } from '@/components/ui/separator';
import { StylesSection } from '@/components/settings/StylesSection';
import { ShapesSection } from '@/components/settings/ShapesSection';
import { AppearanceSection, CategoryCodesSection, DangerSection, ShortcutsSection } from '@/components/settings/sections';

const SECTIONS = [
  { id: 'styles', label: 'Product styles', group: 'Catalogue', Icon: Tags },
  { id: 'codes', label: 'Categories and codes', group: 'Catalogue', Icon: Hash },
  { id: 'shapes', label: 'Diamond shapes', group: 'Diamonds', Icon: Gem },
  { id: 'appearance', label: 'Appearance', group: 'This device', Icon: Palette },
  { id: 'shortcuts', label: 'Keyboard shortcuts', group: 'This device', Icon: Keyboard },
  { id: 'danger', label: 'Danger zone', group: '', Icon: ShieldAlert },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

function SettingsScreen() {
  const pathname = usePathname(), params = useSearchParams();
  const asked = params.get('section');
  const active: SectionId = SECTIONS.find(s => s.id === asked)?.id ?? 'styles';
  const setParams = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    const s = next.toString();
    window.history.replaceState(null, '', s ? `${pathname}?${s}` : pathname); // stays in sync with useSearchParams, no server round trip
  }, [params, pathname]);
  const go = (id: SectionId) => { setParams({ section: id === 'styles' ? null : id, cat: null, q: null }); document.getElementById('main')?.scrollTo({ top: 0 }); };
  const here = SECTIONS.find(s => s.id === active)!;

  return (
    <Page title="Settings" subtitle={here.label}>
      <div className="md:grid md:grid-cols-[200px_minmax(0,1fr)] md:gap-8 lg:grid-cols-[216px_minmax(0,1fr)] lg:gap-10">
        <nav aria-label="Settings sections" className="-mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-line px-4 pb-2 md:sticky md:top-[72px] md:mx-0 md:mb-0 md:flex-col md:gap-px md:self-start md:overflow-visible md:border-b-0 md:px-0 md:pb-0">
          {SECTIONS.map(({ id, label, group, Icon }, i) => {
            const on = active === id, danger = id === 'danger';
            return (
              <div key={id} className="contents">
                {group !== (SECTIONS[i - 1]?.group ?? null) && (group
                  ? <p className={cn('hidden px-2 pb-1 text-xs font-medium text-ink-3 md:block', i > 0 && 'pt-4')}>{group}</p>
                  : <Separator className="mx-2 my-3 hidden w-auto! md:block" />)}
                <Button variant="ghost" onClick={() => go(id)} aria-current={on ? 'page' : undefined}
                  className={cn('shrink-0 justify-start gap-2.5 px-2 text-sm font-normal', on && 'bg-muted font-medium',
                    danger ? (on ? 'text-danger hover:text-danger' : 'text-ink-2 hover:text-danger') : on ? 'text-foreground' : 'text-ink-2')}>
                  <Icon className={cn('size-4 shrink-0', danger && on ? 'text-danger' : on ? 'text-foreground' : 'text-muted-foreground')} strokeWidth={1.75} />{label}
                </Button>
              </div>
            );
          })}
        </nav>

        <div className="min-w-0 pb-10">
          {active === 'styles' && <StylesSection category={params.get('cat')} query={params.get('q') ?? ''} onCategory={c => setParams({ cat: c })} onQuery={q => setParams({ q: q || null })} />}
          {active === 'codes' && <CategoryCodesSection />}
          {active === 'shapes' && <ShapesSection />}
          {active === 'appearance' && <AppearanceSection />}
          {active === 'shortcuts' && <ShortcutsSection />}
          {active === 'danger' && <DangerSection />}
        </div>
      </div>
    </Page>
  );
}

export default function SettingsPage() {
  return <Suspense fallback={null}><SettingsScreen /></Suspense>;
}
