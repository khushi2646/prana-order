'use client';
import { useCallback } from 'react';
import { useTheme as useNextTheme } from 'next-themes';

/** Light / dark / system, kept by next-themes (class `dark` on <html>, saved as `prana-theme`). */
export function useTheme() {
  const { resolvedTheme, theme: choice, setTheme } = useNextTheme();
  const theme: 'light' | 'dark' = resolvedTheme === 'dark' ? 'dark' : 'light';
  const toggle = useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [theme, setTheme]);
  return { theme, toggle, choice: (choice ?? 'light') as 'light' | 'dark' | 'system', setTheme: setTheme as (t: 'light' | 'dark' | 'system') => void };
}
