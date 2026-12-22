'use client';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { SWRConfig } from 'swr';
import { persistentCache, swrDefaults } from '@/lib/client';

const noop = () => () => {};

/** The same cached data layer as the app (so the summary paints at once), without the app shell. */
export default function PrintProviders({ children }: { children: ReactNode }) {
  const [provider] = useState(() => { let cache: Map<string, unknown> | null = null; return () => (cache ??= persistentCache()) as never; });
  // Render after mount: the cache lives in the browser, so the server has nothing to draw.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return <SWRConfig value={{ ...swrDefaults, provider }}>{mounted ? children : null}</SWRConfig>;
}
