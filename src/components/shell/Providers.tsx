'use client';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { SWRConfig } from 'swr';
import { keys, persistentCache, prefetch, swrDefaults } from '@/lib/client';
import { OverlayHost } from '@/components/ui';

const noop = () => () => {};
export const useMounted = () => useSyncExternalStore(noop, () => true, () => false);

/** Data cache + toasts/dialogs. Children render once the browser cache is available, so screens paint with data. */
export default function Providers({ children }: { children: ReactNode }) {
  const [provider] = useState(() => { let cache: Map<string, unknown> | null = null; return () => (cache ??= persistentCache()) as never; });

  // Warm everything the other screens need while the browser is idle.
  useEffect(() => {
    const run = () => [keys.orders, keys.products, keys.gauge, keys.ledger, keys.categoryStyles, keys.shapes].forEach(prefetch);
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (ric) ric(run); else setTimeout(run, 300);
  }, []);

  return (
    <SWRConfig value={{ ...swrDefaults, provider }}>
      {children}
      <OverlayHost />
    </SWRConfig>
  );
}
