'use client';
import { useCallback } from 'react';
import { useSearchParams } from 'next/navigation';

/**
 * Filters and tabs kept in the URL query. Uses the History API directly (Next keeps `useSearchParams` in sync),
 * so typing in a filter never waits on the server. `push: true` adds a Back step (tabs, mode switches).
 */
export function useQuery() {
  const sp = useSearchParams();
  const get = useCallback((k: string) => sp.get(k) ?? '', [sp]);
  const set = useCallback((patch: Record<string, string | null | undefined>, opts?: { push?: boolean }) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) { if (v == null || v === '') next.delete(k); else next.set(k, v); }
    const qs = next.toString();
    const url = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (opts?.push) window.history.pushState(null, '', url); else window.history.replaceState(null, '', url);
  }, []);
  return { get, set };
}
