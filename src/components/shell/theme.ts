'use client';
import { useCallback, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const get = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
export function useTheme() {
  const theme = useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, get, () => 'light' as const);
  const toggle = useCallback(() => {
    const next = get() === 'dark' ? 'light' : 'dark';
    if (next === 'dark') document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('prana-theme', next); } catch { /* ignore */ }
    listeners.forEach(l => l());
  }, []);
  return { theme, toggle };
}
