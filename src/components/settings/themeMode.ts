'use client';
import { useSyncExternalStore } from 'react';
import { useTheme } from '@/components/shell/theme';

export type ThemeMode = 'light' | 'dark' | 'system';
const query = '(prefers-color-scheme: dark)';
const subscribe = (cb: () => void) => { const m = matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };

/** Light / dark / match the device. next-themes keeps the choice and follows the device live when it is "system". */
export function useThemeMode() {
  const { theme, choice, setTheme } = useTheme();
  const systemDark = useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => false);
  return { mode: choice as ThemeMode, theme, setMode: setTheme as (m: ThemeMode) => void, systemDark };
}
