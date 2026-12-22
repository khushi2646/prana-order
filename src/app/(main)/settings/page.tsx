'use client';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Gem, Hash, Keyboard, Palette, ShieldAlert, Tags } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Page } from '@/components/ui';
import { StylesSection } from '@/components/settings/StylesSection';
import { ShapesSection } from '@/components/settings/ShapesSection';
import { AppearanceSection, CategoryCodesSection, DangerSection, ShortcutsSection } from '@/components/settings/sections';

const SECTIONS = [
  { id: 'styles', label: 'Product styles', Icon: Tags },
  { id: 'shapes', label: 'Diamond shapes', Icon: Gem },
  { id: 'codes', label: 'Categories and codes', Icon: Hash },
  { id: 'appearance', label: 'Appearance', Icon: Palette },
  { id: 'shortcuts', label: 'Keyboard shortcuts', Icon: Keyboard },
  { id: 'danger', label: 'Danger zone', Icon: ShieldAlert },
] as const;

/** Which section is nearest the top of the scrolling area, for the highlight in the section list. */
function useActiveSection() {
  const [active, setActive] = useState<string>(SECTIONS[0].id);
  const held = useRef(0); // after a click in the list, keep that choice while the smooth scroll runs
  useEffect(() => {
    const root = document.getElementById('main');
    const els = SECTIONS.map(s => document.getElementById(s.id)).filter((el): el is HTMLElement => !!el);
    const pick = () => {
      if (Date.now() < held.current) return;
      const top = (root?.getBoundingClientRect().top ?? 0) + 150;
      const atEnd = root ? root.scrollTop + root.clientHeight >= root.scrollHeight - 4 : false;
      let cur = els[0]?.id ?? SECTIONS[0].id;
      for (const el of els) if (el.getBoundingClientRect().top <= top) cur = el.id;
      setActive(atEnd && root && root.scrollTop > 0 ? els[els.length - 1].id : cur);
    };
    pick();
    const target: HTMLElement | Window = root ?? window;
    target.addEventListener('scroll', pick, { passive: true });
    window.addEventListener('resize', pick);
    return () => { target.removeEventListener('scroll', pick); window.removeEventListener('resize', pick); };
  }, []);
  const choose = useCallback((id: string) => { held.current = Date.now() + 900; setActive(id); }, []);
  return [active, choose] as const;
}

function SettingsScreen() {
  const router = useRouter(), pathname = usePathname(), params = useSearchParams();
  const [active, choose] = useActiveSection();
  const setParams = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    const s = next.toString();
    router.replace(`${s ? `${pathname}?${s}` : pathname}${window.location.hash}`, { scroll: false });
  }, [params, pathname, router]);
  const go = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    choose(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${id}`);
  };

  return (
    <Page width="default" title="Settings" subtitle="Styles, shapes and this device">
      <div className="lg:grid lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-8">
        <nav aria-label="Settings sections" className="-mx-4 mb-4 flex gap-1 overflow-x-auto px-4 lg:sticky lg:top-24 lg:mx-0 lg:mb-0 lg:flex-col lg:self-start lg:overflow-visible lg:px-0">
          {SECTIONS.map(({ id, label, Icon }) => (
            <a key={id} href={`#${id}`} onClick={go(id)} aria-current={active === id ? 'true' : undefined}
              className={cn('flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-2.5 text-sm font-medium transition-colors',
                active === id ? 'bg-sunken text-ink' : 'text-ink-3 hover:text-ink')}>
              <Icon className={cn('h-4 w-4', active === id && id !== 'danger' && 'text-brand', active === id && id === 'danger' && 'text-danger')} />{label}
            </a>
          ))}
        </nav>

        <div className="min-w-0 space-y-5 pb-10 [&>section]:scroll-mt-24">
          <section id="styles"><StylesSection category={params.get('cat')} query={params.get('q') ?? ''} onCategory={c => setParams({ cat: c, q: null })} onQuery={q => setParams({ q: q || null })} /></section>
          <section id="shapes"><ShapesSection /></section>
          <section id="codes"><CategoryCodesSection /></section>
          <section id="appearance"><AppearanceSection /></section>
          <section id="shortcuts"><ShortcutsSection /></section>
          <section id="danger"><DangerSection /></section>
        </div>
      </div>
    </Page>
  );
}

export default function SettingsPage() {
  return <Suspense fallback={null}><SettingsScreen /></Suspense>;
}
