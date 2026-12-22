'use client';
import type { ReactNode } from 'react';
import { ThemeProvider as NextThemes } from 'next-themes';
import { TooltipProvider } from '@/components/ui/tooltip';

/** Theme (class on <html>) and tooltips for everything below. Used by every root layout. */
export default function ThemeProvider({ children, forced }: { children: ReactNode; forced?: 'light' | 'dark' }) {
  return (
    <NextThemes attribute="class" defaultTheme="light" enableSystem storageKey="prana-theme" forcedTheme={forced} disableTransitionOnChange>
      <TooltipProvider delayDuration={250}>{children}</TooltipProvider>
    </NextThemes>
  );
}
